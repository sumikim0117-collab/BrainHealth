import "server-only";
/**
 * 로컬 모드(LOCAL_MODE=true) 전용 Supabase 클라이언트 대체 구현.
 * DB 연동 전 임시 실행용이며, 앱이 실제로 쓰는 기능만 흉내 낸다:
 *  - from(): select(관계 임베딩·count 포함)/insert/update/upsert/delete, eq·neq·in·gt·gte·lt·lte·is·not·or·ilike,
 *            order·limit·single·maybeSingle
 *  - RLS 정책 (supabase/migrations/20261205000002_security.sql 와 같은 규칙), 유니크 제약, 감사로그·가입 트리거
 *  - rpc("log_access", "switch_organization", "delete_organization"), storage(org-assets) upload/download
 *  - auth: signInWithPassword, signUp, signOut, getUser, admin.createUser/deleteUser/listUsers/updateUserById (쿠키 세션)
 *    카카오 로그인(signInWithOAuth)은 지원하지 않는다
 */
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { getSchema, nowIso, withDefaults, type Row, type Table } from "./schema";
import { DATA_DIR, getStore, hashPassword, persist, verifyPassword, type StoreData } from "./store";

export const LOCAL_SESSION_COOKIE = "bh_local_session";

type PgError = { message: string; code: string; details: string | null; hint: string | null };
type Result = { data: unknown; error: PgError | null; count?: number | null; status: number; statusText: string };

const err = (message: string, code = "XX000"): PgError => ({ message, code, details: null, hint: null });
const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

export interface CookieJar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): void;
}

// ---------------------------------------------------------------------
// 권한 (RLS 헬퍼 함수와 같은 의미)
// ---------------------------------------------------------------------
interface Auth {
  admin: boolean; // service_role: RLS 무시
  uid: string | null;
}
interface Perm {
  admin: boolean;
  uid: string | null;
  role: string | null; // app_current_role
  isSys: boolean; // app_is_system_admin
  userOrg: string | null; // app_user_org_id
  currentOrg: string | null; // app_current_org_id
}

function perm(db: StoreData, a: Auth): Perm {
  const u = a.uid ? db.tables.users.find((r) => r.id === a.uid) : undefined;
  const org = u?.organization_id ? db.tables.organizations.find((o) => o.id === u.organization_id) : undefined;
  // 현재 기관의 활성 소속 (app_current_org_id / app_current_role)
  const m = u?.organization_id
    ? db.tables.memberships.find((r) => r.user_id === u.id && r.organization_id === u.organization_id && r.active)
    : undefined;
  const role = !u || !u.active ? null : u.role === "system_admin" ? "system_admin" : ((m?.role as string) ?? null);
  return {
    admin: a.admin,
    uid: a.uid,
    role,
    isSys: role === "system_admin",
    userOrg: (u?.organization_id as string) ?? null,
    currentOrg: u && u.active && m && org?.status === "approved" && (u.role === "org_admin" || u.role === "staff") ? (org.id as string) : null,
  };
}

/** 소속이 바뀌면 현재 기관·권한을 맞춘다 (sync_current_org) */
function syncCurrentOrg(db: StoreData, userId: unknown) {
  const u = db.tables.users.find((r) => r.id === userId);
  if (!u || u.role === "system_admin") return;
  let org = u.organization_id as string | null;
  let role = (db.tables.memberships.find((r) => r.user_id === u.id && r.organization_id === org && r.active)?.role as string) ?? null;
  if (role === null) {
    const approved = (orgId: unknown) => db.tables.organizations.find((o) => o.id === orgId)?.status === "approved";
    const next = db.tables.memberships
      .filter((r) => r.user_id === u.id && r.active)
      .sort((a, b) => Number(approved(b.organization_id)) - Number(approved(a.organization_id)) || String(a.created_at).localeCompare(String(b.created_at)))[0];
    org = (next?.organization_id as string) ?? null;
    role = (next?.role as string) ?? null;
  }
  const nextRole = role ?? "staff";
  if (u.organization_id !== org || u.role !== nextRole) {
    const old = clone(u);
    u.organization_id = org;
    u.role = nextRole;
    u.updated_at = nowIso();
    audit(db, { admin: true, uid: null }, "update", "users", old, u);
  }
}

/** 쓰기 후 트리거 (memberships_sync) */
function afterWrite(db: StoreData, table: string, rows: Row[]) {
  if (table !== "memberships") return;
  for (const id of new Set(rows.map((r) => r.user_id))) syncCurrentOrg(db, id);
}

const ORG_DATA = ["members", "health_profiles", "consents", "assessment_sessions", "assessment_results", "analysis_results", "exercise_plans", "exercise_plan_items", "programs", "program_members", "attendance", "exercise_logs", "reports"];
const ORG_INSERT = ["members", "consents", "assessment_results", "analysis_results", "exercise_plans", "exercise_plan_items", "programs", "program_members", "attendance", "exercise_logs", "reports"];
const ORG_DELETE = ["exercise_plan_items", "program_members", "attendance"];
const MASTER = ["assessment_types", "reference_standards", "exercise_library", "recommendation_rules"];
const AUDITED = ["organizations", "users", "memberships", "members", "health_profiles", "consents", "assessment_sessions", "assessment_results", "exercise_plans", "exercise_plan_items", "programs", "program_members", "attendance", "exercise_logs", "reference_standards", "exercise_library", "recommendation_rules"];

function hasSensitiveConsent(db: StoreData, memberId: unknown) {
  const latest = db.tables.consents
    .filter((c) => c.member_id === memberId && c.consent_type === "sensitive")
    .sort((a, b) => String(b.recorded_at).localeCompare(String(a.recorded_at)))[0];
  return Boolean(latest?.granted);
}

const inOrg = (p: Perm, r: Row) => p.currentOrg !== null && r.organization_id === p.currentOrg;

function canSelect(db: StoreData, p: Perm, t: string, r: Row): boolean {
  if (p.admin) return true;
  if (!p.uid) return false;
  if (t === "organizations") {
    return r.id === p.userOrg || p.isSys || db.tables.memberships.some((m) => m.user_id === p.uid && m.organization_id === r.id && m.active);
  }
  if (t === "users") {
    return (
      r.id === p.uid ||
      p.isSys ||
      (p.currentOrg !== null && db.tables.memberships.some((m) => m.user_id === r.id && m.organization_id === p.currentOrg))
    );
  }
  if (t === "memberships") return r.user_id === p.uid || inOrg(p, r) || p.isSys;
  if (ORG_DATA.includes(t)) return inOrg(p, r);
  if (MASTER.includes(t)) return true;
  if (t === "audit_logs") return (inOrg(p, r) && p.role === "org_admin") || (p.isSys && r.organization_id === null);
  return false;
}
function canUpdateUsing(p: Perm, t: string, r: Row): boolean {
  if (p.admin) return true;
  if (!p.uid) return false;
  if (t === "organizations") return (r.id === p.currentOrg && p.role === "org_admin") || p.isSys;
  if (t === "users" || t === "memberships") return p.isSys;
  if (ORG_DATA.includes(t)) return inOrg(p, r);
  if (MASTER.includes(t)) return p.isSys;
  return false;
}
function canUpdateCheck(p: Perm, t: string, r: Row): boolean {
  if (p.admin) return true;
  return canUpdateUsing(p, t, r);
}
function canInsert(db: StoreData, p: Perm, t: string, r: Row): boolean {
  if (p.admin) return true;
  if (!p.uid) return false;
  if (t === "memberships" || t === "organizations") return p.isSys;
  if (ORG_INSERT.includes(t)) return inOrg(p, r);
  if (t === "health_profiles" || t === "assessment_sessions") return inOrg(p, r) && hasSensitiveConsent(db, r.member_id);
  if (MASTER.includes(t)) return p.isSys;
  return false;
}
function canDelete(p: Perm, t: string, r: Row): boolean {
  if (p.admin) return true;
  if (t === "memberships") return p.isSys;
  return ORG_DELETE.includes(t) && inOrg(p, r);
}

// ---------------------------------------------------------------------
// 제약·트리거
// ---------------------------------------------------------------------
const UNIQUES: Record<string, { cols: string[]; where?: (r: Row) => boolean }[]> = {
  members: [{ cols: ["organization_id", "member_no"] }],
  assessment_results: [{ cols: ["session_id", "type_code"], where: (r) => r.is_current === true }],
  analysis_results: [{ cols: ["session_id"], where: (r) => r.is_current === true }],
  exercise_library: [{ cols: ["exercise_code"] }],
  program_members: [{ cols: ["program_id", "member_id"] }],
  attendance: [{ cols: ["program_member_id", "session_date"] }],
  memberships: [{ cols: ["user_id", "organization_id"] }],
};

function uniqueViolation(table: Table, rows: Row[], candidate: Row, self?: Row): string | null {
  const checks = [{ cols: [table.pk] }, ...(UNIQUES[table.name] ?? [])];
  for (const u of checks) {
    if (u.where && !u.where(candidate)) continue;
    const clash = rows.find(
      (r) => r !== self && (!u.where || u.where(r)) && u.cols.every((c) => r[c] !== null && String(r[c]) === String(candidate[c])),
    );
    if (clash) return `duplicate key value violates unique constraint "${table.name}_${u.cols.join("_")}_key"`;
  }
  return null;
}

function audit(db: StoreData, a: Auth, op: "insert" | "update" | "delete", t: string, oldRow: Row | null, newRow: Row | null) {
  if (!AUDITED.includes(t)) return;
  const row = (newRow ?? oldRow)!;
  addAuditLog(db, {
    organization_id: t === "organizations" ? row.id : (row.organization_id ?? null),
    actor_id: a.uid,
    action: op,
    table_name: t,
    record_id: row.id === undefined || row.id === null ? null : String(row.id),
    old_data: op === "insert" ? null : clone(oldRow),
    new_data: op === "delete" ? null : clone(newRow),
    detail: null,
  });
}

function addAuditLog(db: StoreData, r: Row) {
  db.seq.audit_logs = (db.seq.audit_logs ?? 0) + 1;
  db.tables.audit_logs.push({ id: db.seq.audit_logs, ...r, created_at: nowIso() });
}

// ---------------------------------------------------------------------
// select 문자열 파싱·임베딩
// ---------------------------------------------------------------------
type Node = { kind: "star" } | { kind: "col"; name: string; alias: string } | { kind: "count" } | { kind: "embed"; rel: string; hint?: string; alias: string; children: Node[] };

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function parseSelect(s: string): Node[] {
  return splitTop(s.replace(/\s+/g, " ")).map((part): Node => {
    if (part === "*") return { kind: "star" };
    if (part === "count" || part === "count()") return { kind: "count" };
    const em = part.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\s*\((.*)\)$/);
    if (em) return { kind: "embed", alias: em[1] ?? em[2], rel: em[2], hint: em[3], children: parseSelect(em[4] || "*") };
    const cm = part.match(/^(?:(\w+):)?(\w+)(?:::\w+)?$/);
    if (!cm) throw new Error(`지원하지 않는 select 구문: ${part}`);
    return { kind: "col", alias: cm[1] ?? cm[2], name: cm[2] };
  });
}

function project(db: StoreData, p: Perm, table: string, row: Row, nodes: Node[]): Row {
  const schema = getSchema();
  const out: Row = {};
  for (const n of nodes) {
    if (n.kind === "star") for (const c of schema[table].columns) out[c.name] = clone(row[c.name]);
    else if (n.kind === "col") {
      if (!(n.name in row)) throw new Error(`column ${table}.${n.name} does not exist`);
      out[n.alias] = clone(row[n.name]);
    } else if (n.kind === "embed") out[n.alias] = embed(db, p, table, row, n);
  }
  return out;
}

function embed(db: StoreData, p: Perm, table: string, row: Row, n: Extract<Node, { kind: "embed" }>): unknown {
  const schema = getSchema();
  const target = schema[n.rel];
  if (!target) throw new Error(`Could not find a relationship between '${table}' and '${n.rel}'`);
  // 다대일: 현재 테이블의 FK 컬럼이 대상 테이블을 가리킴
  const own = schema[table].columns.filter((c) => c.ref?.table === n.rel && (n.hint ? c.name === n.hint : c.name !== "organization_id" || n.rel === "organizations"));
  if (own.length) {
    const fk = own[0];
    const t = db.tables[n.rel].find((r) => r[fk.ref!.column] === row[fk.name] && row[fk.name] !== null);
    return t && canSelect(db, p, n.rel, t) ? project(db, p, n.rel, t, n.children) : null;
  }
  // 일대다: 대상 테이블의 FK 컬럼이 현재 테이블을 가리킴
  const back = target.columns.filter((c) => c.ref?.table === table && (!n.hint || c.name === n.hint));
  if (!back.length) throw new Error(`Could not find a relationship between '${table}' and '${n.rel}'`);
  const fk = back[0];
  const rows = db.tables[n.rel].filter((r) => r[fk.name] === row[fk.ref!.column] && canSelect(db, p, n.rel, r));
  if (n.children.length === 1 && n.children[0].kind === "count") return [{ count: rows.length }];
  return rows.map((r) => project(db, p, n.rel, r, n.children));
}

// ---------------------------------------------------------------------
// 필터
// ---------------------------------------------------------------------
type Filter = (r: Row) => boolean;

function compare(a: unknown, b: unknown): number {
  if (typeof a === "number" || typeof b === "number") return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}
function likeToRegex(pattern: string, ci: boolean) {
  const re = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${re}$`, ci ? "is" : "s");
}
const parseLit = (v: string): unknown => (v === "null" ? null : v === "true" ? true : v === "false" ? false : v);

function opFilter(col: string, op: string, value: unknown): Filter {
  switch (op) {
    case "eq":
      return (r) => r[col] !== null && r[col] !== undefined && value !== null && String(r[col]) === String(value);
    case "neq":
      return (r) => r[col] !== null && r[col] !== undefined && String(r[col]) !== String(value);
    case "gt":
      return (r) => r[col] != null && compare(r[col], value) > 0;
    case "gte":
      return (r) => r[col] != null && compare(r[col], value) >= 0;
    case "lt":
      return (r) => r[col] != null && compare(r[col], value) < 0;
    case "lte":
      return (r) => r[col] != null && compare(r[col], value) <= 0;
    case "is":
      return (r) => (value === null ? r[col] === null || r[col] === undefined : r[col] === value);
    case "in": {
      const list = (Array.isArray(value) ? value : String(value).replace(/^\(|\)$/g, "").split(",")).map(String);
      return (r) => r[col] != null && list.includes(String(r[col]));
    }
    case "like":
    case "ilike": {
      const re = likeToRegex(String(value), op === "ilike");
      return (r) => r[col] != null && re.test(String(r[col]));
    }
    default:
      throw new Error(`지원하지 않는 필터 연산자: ${op}`);
  }
}

// ---------------------------------------------------------------------
// 쿼리 빌더
// ---------------------------------------------------------------------
class LocalQuery implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private columns: string | null = null; // null: 결과 행을 돌려주지 않음
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean; nullsFirst: boolean }[] = [];
  private limitN: number | null = null;
  private rangeFrom = 0;
  private mode: "many" | "single" | "maybe" = "many";
  private payload: Row[] = [];
  private patch: Row = {};
  private onConflict: string[] | null = null;
  private ignoreDuplicates = false;
  private countMode = false;
  private head = false;

  constructor(
    private readonly auth: Auth,
    private readonly table: string,
  ) {}

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    this.columns = cols;
    if (opts?.count) this.countMode = true;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }
  upsert(values: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    this.onConflict = opts?.onConflict ? opts.onConflict.split(",").map((s) => s.trim()) : null;
    this.ignoreDuplicates = Boolean(opts?.ignoreDuplicates);
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.patch = values;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }

  private add(col: string, op: string, value: unknown) {
    this.filters.push(opFilter(col, op, value));
    return this;
  }
  eq(c: string, v: unknown) {
    return this.add(c, "eq", v);
  }
  neq(c: string, v: unknown) {
    return this.add(c, "neq", v);
  }
  gt(c: string, v: unknown) {
    return this.add(c, "gt", v);
  }
  gte(c: string, v: unknown) {
    return this.add(c, "gte", v);
  }
  lt(c: string, v: unknown) {
    return this.add(c, "lt", v);
  }
  lte(c: string, v: unknown) {
    return this.add(c, "lte", v);
  }
  is(c: string, v: unknown) {
    return this.add(c, "is", v);
  }
  in(c: string, v: unknown[]) {
    return this.add(c, "in", v);
  }
  like(c: string, v: string) {
    return this.add(c, "like", v);
  }
  ilike(c: string, v: string) {
    return this.add(c, "ilike", v);
  }
  not(c: string, op: string, v: unknown) {
    const f = opFilter(c, op, v);
    this.filters.push((r) => !f(r));
    return this;
  }
  filter(c: string, op: string, v: unknown) {
    return this.add(c, op, typeof v === "string" ? parseLit(v) : v);
  }
  match(obj: Row) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  or(expr: string) {
    const parts = expr.split(",").map((s) => {
      const m = s.trim().match(/^(\w+)\.(not\.)?(\w+)\.(.*)$/);
      if (!m) throw new Error(`지원하지 않는 or 구문: ${s}`);
      const f = opFilter(m[1], m[3], parseLit(m[4]));
      return m[2] ? (r: Row) => !f(r) : f;
    });
    this.filters.push((r) => parts.some((f) => f(r)));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const asc = opts?.ascending ?? true;
    this.orders.push({ col, asc, nullsFirst: opts?.nullsFirst ?? !asc });
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number) {
    this.rangeFrom = from;
    this.limitN = to - from + 1;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }
  returns() {
    return this;
  }
  throwOnError() {
    return this;
  }
  abortSignal() {
    return this;
  }

  then<A = Result, B = never>(onOk?: ((v: Result) => A | PromiseLike<A>) | null, onErr?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(onOk, onErr);
  }

  private async run(): Promise<Result> {
    try {
      const db = await getStore();
      const schema = getSchema();
      const table = schema[this.table];
      if (!table) return this.fail(err(`relation "public.${this.table}" does not exist`, "42P01"));
      const p = perm(db, this.auth);
      const rows = db.tables[this.table];

      let affected: Row[];
      if (this.op === "select") {
        affected = rows.filter((r) => canSelect(db, p, this.table, r) && this.filters.every((f) => f(r)));
      } else if (this.op === "insert" || this.op === "upsert") {
        const r = this.write(db, p, table);
        if ("error" in r) return this.fail(r.error);
        affected = r.rows;
      } else if (this.op === "update") {
        const r = this.doUpdate(db, p, table);
        if ("error" in r) return this.fail(r.error);
        affected = r.rows;
      } else {
        affected = rows.filter((r) => canDelete(p, this.table, r) && this.filters.every((f) => f(r)));
        db.tables[this.table] = rows.filter((r) => !affected.includes(r));
        for (const r of affected) audit(db, this.auth, "delete", this.table, r, null);
        afterWrite(db, this.table, affected);
        if (affected.length) persist();
      }

      // 쓰기 후 .select() 가 없으면 행을 돌려주지 않는다 (PostgREST 와 같음)
      if (this.op !== "select" && this.columns === null) return { data: null, error: null, status: 204, statusText: "No Content" };
      if (this.op !== "select") affected = affected.filter((r) => canSelect(db, p, this.table, r));

      const count = affected.length;
      for (const o of [...this.orders].reverse()) {
        affected = [...affected].sort((a, b) => {
          const x = a[o.col];
          const y = b[o.col];
          if (x == null && y == null) return 0;
          if (x == null) return o.nullsFirst ? -1 : 1;
          if (y == null) return o.nullsFirst ? 1 : -1;
          return o.asc ? compare(x, y) : compare(y, x);
        });
      }
      if (this.rangeFrom || this.limitN !== null) affected = affected.slice(this.rangeFrom, this.limitN === null ? undefined : this.rangeFrom + this.limitN);

      const nodes = parseSelect(this.columns ?? "*");
      const data = this.head ? null : affected.map((r) => project(db, p, this.table, r, nodes));
      const extra = this.countMode ? { count } : {};
      if (this.mode === "many" || data === null) return { data, error: null, status: 200, statusText: "OK", ...extra };
      if (data.length === 1) return { data: data[0], error: null, status: 200, statusText: "OK", ...extra };
      if (data.length === 0 && this.mode === "maybe") return { data: null, error: null, status: 200, statusText: "OK", ...extra };
      return this.fail(err(`JSON object requested, multiple (or no) rows returned (${data.length} rows)`, "PGRST116"));
    } catch (e) {
      return this.fail(err(e instanceof Error ? e.message : String(e)));
    }
  }

  private fail(e: PgError): Result {
    return { data: null, error: e, status: 400, statusText: "Bad Request" };
  }

  private write(db: StoreData, p: Perm, table: Table): { rows: Row[] } | { error: PgError } {
    const rows = db.tables[this.table];
    const conflictCols = this.onConflict ?? [table.pk];
    const toInsert: Row[] = [];
    const toUpdate: { target: Row; next: Row }[] = [];
    const result: Row[] = [];
    for (const input of this.payload) {
      if (this.op === "upsert") {
        const existing = rows.find((r) => conflictCols.every((c) => input[c] !== undefined && String(r[c]) === String(input[c])));
        if (existing) {
          if (this.ignoreDuplicates) continue;
          if (!canUpdateUsing(p, this.table, existing)) return { error: err(`new row violates row-level security policy for table "${this.table}"`, "42501") };
          const next = { ...existing, ...input };
          if ("updated_at" in existing) next.updated_at = nowIso();
          toUpdate.push({ target: existing, next });
          continue;
        }
      }
      const d = withDefaults(table, clone(input));
      if ("error" in d) return { error: err(d.error, "PGRST204") };
      // generated always as identity (audit_logs.id): 저장소 일련번호 사용
      for (const c of table.columns) {
        if (c.identity) {
          db.seq[this.table] = (db.seq[this.table] ?? 0) + 1;
          d.row[c.name] = db.seq[this.table];
        }
      }
      if (!canInsert(db, p, this.table, d.row)) return { error: err(`new row violates row-level security policy for table "${this.table}"`, "42501") };
      const dup = uniqueViolation(table, [...rows, ...toInsert], d.row);
      if (dup) return { error: err(dup, "23505") };
      toInsert.push(d.row);
    }
    for (const { target, next } of toUpdate) {
      const old = clone(target);
      Object.assign(target, next);
      audit(db, this.auth, "update", this.table, old, target);
      result.push(target);
    }
    for (const r of toInsert) {
      rows.push(r);
      audit(db, this.auth, "insert", this.table, null, r);
      result.push(r);
    }
    afterWrite(db, this.table, result);
    if (result.length) persist();
    return { rows: result };
  }

  private doUpdate(db: StoreData, p: Perm, table: Table): { rows: Row[] } | { error: PgError } {
    const rows = db.tables[this.table];
    const known = new Set(table.columns.map((c) => c.name));
    for (const k of Object.keys(this.patch)) if (!known.has(k)) return { error: err(`Could not find the '${k}' column of '${this.table}'`, "PGRST204") };
    const targets = rows.filter((r) => canUpdateUsing(p, this.table, r) && this.filters.every((f) => f(r)));
    const plans: { target: Row; next: Row }[] = [];
    for (const t of targets) {
      const next = { ...t, ...clone(this.patch) };
      if ("updated_at" in t) next.updated_at = nowIso();
      if (this.table === "organizations" && p.uid && !p.isSys) {
        if (next.status !== t.status || next.approved_at !== t.approved_at || next.approved_by !== t.approved_by) {
          return { error: err("기관 승인 상태는 시스템 관리자만 변경할 수 있습니다", "P0001") };
        }
      }
      if (!canUpdateCheck(p, this.table, next)) return { error: err(`new row violates row-level security policy for table "${this.table}"`, "42501") };
      const dup = uniqueViolation(table, rows, next, t);
      if (dup) return { error: err(dup, "23505") };
      plans.push({ target: t, next });
    }
    for (const { target, next } of plans) {
      const old = clone(target);
      Object.assign(target, next);
      audit(db, this.auth, "update", this.table, old, target);
    }
    afterWrite(db, this.table, plans.map((x) => x.target));
    if (plans.length) persist();
    return { rows: plans.map((x) => x.target) };
  }
}

// ---------------------------------------------------------------------
// Storage (.local-data/storage/<bucket>/<path>)
// ---------------------------------------------------------------------
function storageBucket(a: Auth, bucket: string) {
  const fileOf = (path: string) => {
    const full = normalize(join(DATA_DIR, "storage", bucket, path));
    if (!full.startsWith(normalize(join(DATA_DIR, "storage", bucket)))) throw new Error("invalid path");
    return full;
  };
  const allowed = async (path: string, write: boolean) => {
    if (a.admin) return true;
    const p = perm(await getStore(), a);
    return bucket === "org-assets" && p.currentOrg !== null && path.split("/")[0] === p.currentOrg && (!write || p.role === "org_admin");
  };
  return {
    async upload(path: string, body: Uint8Array | ArrayBuffer | Buffer, opts?: { upsert?: boolean }) {
      if (!(await allowed(path, true))) return { data: null, error: err("new row violates row-level security policy", "42501") };
      const f = fileOf(path);
      if (existsSync(f) && !opts?.upsert) return { data: null, error: err("The resource already exists", "409") };
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, Buffer.from(body instanceof ArrayBuffer ? new Uint8Array(body) : body));
      return { data: { path, id: path, fullPath: `${bucket}/${path}` }, error: null };
    },
    async download(path: string) {
      const f = fileOf(path);
      if (!(await allowed(path, false)) || !existsSync(f)) return { data: null, error: err("Object not found", "404") };
      return { data: new Blob([readFileSync(f)]), error: null };
    },
  };
}

// ---------------------------------------------------------------------
// 클라이언트
// ---------------------------------------------------------------------
function sign(secret: string, uid: string) {
  return createHmac("sha256", secret).update(uid).digest("hex");
}

function publicUser(u: { id: string; email: string; user_metadata: Row; created_at: string }) {
  return {
    id: u.id,
    email: u.email,
    user_metadata: u.user_metadata,
    app_metadata: { provider: "email", providers: ["email"] },
    identities: [{ provider: "email" }],
    aud: "authenticated",
    role: "authenticated",
    created_at: u.created_at,
  };
}

const AUTH_ERR = (message: string, code = "invalid_credentials") => ({ message, code, status: 400, name: "AuthApiError" });

function makeClient(auth: Auth, cookies?: CookieJar) {
  const setSession = (secret: string, uid: string | null) => {
    if (!cookies) return;
    try {
      if (uid) cookies.set(LOCAL_SESSION_COOKIE, `${uid}.${sign(secret, uid)}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
      else cookies.set(LOCAL_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
    } catch {
      // 서버 컴포넌트에서는 쿠키를 쓸 수 없다 (서버 액션·라우트에서만 로그인/로그아웃한다)
    }
  };

  async function createAuthUser(email: string, password: string, meta: Row) {
    const db = await getStore();
    const e = email.trim().toLowerCase();
    if (db.auth_users.some((u) => u.email === e)) return { user: null, error: AUTH_ERR("User already registered", "user_already_exists") };
    const u = { id: randomUUID(), email: e, password_hash: hashPassword(password), user_metadata: meta, created_at: nowIso() };
    db.auth_users.push(u);
    // 가입 트리거 (handle_new_auth_user)
    if (meta.signup_kind === "organization") {
      const schema = getSchema();
      const types = ["senior_welfare", "public_health", "day_care", "health_promotion", "other"];
      const type = types.includes(String(meta.org_type)) ? String(meta.org_type) : "other";
      const org = withDefaults(schema.organizations, {
        name: String(meta.org_name || "이름 없음").slice(0, 200),
        org_type: type,
        address: meta.org_address ? String(meta.org_address).slice(0, 300) : null,
        phone: meta.org_phone ? String(meta.org_phone).slice(0, 50) : null,
        status: "pending",
      });
      if ("row" in org) {
        db.tables.organizations.push(org.row);
        audit(db, { admin: true, uid: null }, "insert", "organizations", null, org.row);
        const usr = withDefaults(schema.users, { id: u.id, organization_id: org.row.id, role: "org_admin", name: String(meta.user_name || e).slice(0, 100), email: e });
        const mem = withDefaults(schema.memberships, { user_id: u.id, organization_id: org.row.id, role: "org_admin" });
        if ("row" in usr && "row" in mem) {
          db.tables.users.push(usr.row);
          audit(db, { admin: true, uid: null }, "insert", "users", null, usr.row);
          db.tables.memberships.push(mem.row);
          audit(db, { admin: true, uid: null }, "insert", "memberships", null, mem.row);
        }
      }
    } else if (meta.signup_kind === "instructor") {
      // 소속 없는 강사 계정: 시스템 관리자가 기관을 배정한다
      const usr = withDefaults(getSchema().users, { id: u.id, organization_id: null, role: "staff", name: String(meta.user_name || e).slice(0, 100), email: e });
      if ("row" in usr) {
        db.tables.users.push(usr.row);
        audit(db, { admin: true, uid: null }, "insert", "users", null, usr.row);
      }
    }
    persist();
    return { user: publicUser(u), error: null };
  }

  return {
    from: (table: string) => new LocalQuery(auth, table),
    async rpc(fn: string, args: Row) {
      if (fn === "switch_organization") {
        const db = await getStore();
        const u = db.tables.users.find((r) => r.id === auth.uid);
        const m = db.tables.memberships.find((r) => r.user_id === auth.uid && r.organization_id === args.p_org && r.active);
        if (!u || !u.active || !m) return { data: null, error: err("소속되지 않은 기관입니다", "P0001") };
        const old = clone(u);
        u.organization_id = m.organization_id;
        u.role = m.role;
        u.updated_at = nowIso();
        audit(db, auth, "update", "users", old, u);
        persist();
        return { data: null, error: null };
      }
      if (fn === "delete_organization") {
        const db = await getStore();
        if (!perm(db, auth).isSys) return { data: null, error: err("시스템 관리자만 기관을 삭제할 수 있습니다", "P0001") };
        const org = db.tables.organizations.find((o) => o.id === args.p_org);
        if (!org) return { data: null, error: err("기관을 찾을 수 없습니다", "P0001") };
        // 기관 데이터가 있으면 삭제하지 않는다 (DB에서는 외래키 위반)
        if (ORG_DATA.some((t) => db.tables[t].some((r) => r.organization_id === org.id))) {
          return { data: null, error: err("회원·평가·프로그램 등 데이터가 있는 기관은 삭제할 수 없습니다. 이용 중지로 바꾸세요.", "P0001") };
        }
        const mems = db.tables.memberships.filter((m) => m.organization_id === org.id);
        db.tables.memberships = db.tables.memberships.filter((m) => m.organization_id !== org.id);
        for (const m of mems) audit(db, auth, "delete", "memberships", m, null);
        afterWrite(db, "memberships", mems);
        for (const u of db.tables.users) if (u.organization_id === org.id && u.role !== "system_admin") u.organization_id = null;
        db.tables.organizations = db.tables.organizations.filter((o) => o !== org);
        audit(db, auth, "delete", "organizations", org, null);
        persist();
        return { data: null, error: null };
      }
      if (fn !== "log_access") return { data: null, error: err(`function ${fn} does not exist`, "42883") };
      if (!["select", "print", "export", "approve"].includes(String(args.p_action))) return { data: null, error: err(`invalid audit action ${args.p_action}`, "P0001") };
      const db = await getStore();
      const p = perm(db, auth);
      addAuditLog(db, { organization_id: p.currentOrg, actor_id: auth.uid, action: args.p_action, table_name: args.p_table, record_id: args.p_record ?? null, old_data: null, new_data: null, detail: args.p_detail ?? null });
      persist();
      return { data: null, error: null };
    },
    storage: { from: (bucket: string) => storageBucket(auth, bucket) },
    auth: {
      async getUser() {
        if (!auth.uid) return { data: { user: null }, error: AUTH_ERR("Auth session missing!", "session_missing") };
        const db = await getStore();
        const u = db.auth_users.find((x) => x.id === auth.uid);
        return u ? { data: { user: publicUser(u) }, error: null } : { data: { user: null }, error: AUTH_ERR("User not found", "user_not_found") };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const db = await getStore();
        const u = db.auth_users.find((x) => x.email === email.trim().toLowerCase());
        if (!u || !verifyPassword(password, u.password_hash)) return { data: { user: null, session: null }, error: AUTH_ERR("Invalid login credentials") };
        setSession(db.secret, u.id);
        return { data: { user: publicUser(u), session: { user: publicUser(u) } }, error: null };
      },
      async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Row } }) {
        const { user, error } = await createAuthUser(email, password, options?.data ?? {});
        if (error || !user) return { data: { user: null, session: null }, error };
        setSession((await getStore()).secret, user.id); // 로컬은 이메일 인증 없이 바로 로그인
        return { data: { user, session: { user } }, error: null };
      },
      async signOut() {
        setSession("", null);
        return { error: null };
      },
      async signInWithOAuth() {
        return { data: { provider: null, url: null }, error: AUTH_ERR("로컬 모드에서는 카카오 로그인을 사용할 수 없습니다.", "provider_disabled") };
      },
      async exchangeCodeForSession() {
        return { data: { user: null, session: null }, error: AUTH_ERR("로컬 모드에서는 카카오 로그인을 사용할 수 없습니다.", "provider_disabled") };
      },
      admin: {
        async listUsers() {
          if (!auth.admin) return { data: { users: [] }, error: AUTH_ERR("User not allowed", "not_admin") };
          const db = await getStore();
          return { data: { users: db.auth_users.map(publicUser) }, error: null };
        },
        async updateUserById(id: string, attrs: { password?: string }) {
          if (!auth.admin) return { data: { user: null }, error: AUTH_ERR("User not allowed", "not_admin") };
          const db = await getStore();
          const u = db.auth_users.find((x) => x.id === id);
          if (!u) return { data: { user: null }, error: AUTH_ERR("User not found", "user_not_found") };
          if (attrs.password) u.password_hash = hashPassword(attrs.password);
          persist();
          return { data: { user: publicUser(u) }, error: null };
        },
        async createUser({ email, password }: { email: string; password: string; email_confirm?: boolean }) {
          if (!auth.admin) return { data: { user: null }, error: AUTH_ERR("User not allowed", "not_admin") };
          const { user, error } = await createAuthUser(email, password, {});
          return { data: { user }, error };
        },
        async deleteUser(id: string) {
          if (!auth.admin) return { data: null, error: AUTH_ERR("User not allowed", "not_admin") };
          const db = await getStore();
          db.auth_users = db.auth_users.filter((u) => u.id !== id);
          db.tables.users = db.tables.users.filter((u) => u.id !== id);
          db.tables.memberships = db.tables.memberships.filter((m) => m.user_id !== id);
          persist();
          return { data: null, error: null };
        },
      },
    },
  };
}

/** 요청 쿠키의 로컬 세션으로 접속하는 클라이언트 (RLS 적용) */
export async function createLocalClient(cookies: CookieJar) {
  const raw = cookies.get(LOCAL_SESSION_COOKIE)?.value ?? "";
  const [uid, sig] = raw.split(".");
  let valid: string | null = null;
  if (uid && sig) {
    const db = await getStore();
    if (sign(db.secret, uid) === sig) valid = uid;
  }
  return makeClient({ admin: false, uid: valid }, cookies);
}

/** service_role 에 해당: RLS 무시 */
export function createLocalAdminClient() {
  return makeClient({ admin: true, uid: null });
}
