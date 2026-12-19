import "server-only";
/**
 * 로컬 모드 저장소: .local-data/db.json 한 파일에 모든 테이블을 저장한다.
 * 처음 실행할 때 마스터 데이터(마이그레이션 SQL)와 데모 기관·계정·회원을 만든다.
 * 초기화하려면 dev 서버를 끄고 .local-data 폴더를 지운 뒤 다시 실행한다.
 */
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_ADMIN_EMAIL, DEMO_STAFF_EMAIL, seedDemo, type DemoDb } from "@/lib/demo/seed";
import { getSchema, nowIso, parseMasterData, withDefaults, type Row } from "./schema";

export interface AuthUser {
  id: string;
  email: string;
  password_hash: string;
  user_metadata: Row;
  created_at: string;
}

export interface StoreData {
  version: 1;
  secret: string;
  tables: Record<string, Row[]>;
  auth_users: AuthUser[];
  seq: Record<string, number>;
}

// Vercel(데모 모드)에서는 쓰기 가능한 곳이 /tmp 뿐이다. LOCAL_DATA_DIR 로 바꿀 수 있다 (데모 데이터 빌드용).
export const DATA_DIR = process.env.LOCAL_DATA_DIR || (process.env.VERCEL ? "/tmp/bh-local" : join(process.cwd(), ".local-data"));
const DB_FILE = join(DATA_DIR, "db.json");
/** 빌드 때 만든 데모 데이터 (scripts/build-demo-data.mjs). 서버가 여러 대 떠도 모두 같은 데이터·계정에서 시작한다. */
export const DEMO_SNAPSHOT = join(process.cwd(), ".demo", "db.json");

export const LOCAL_SYSADMIN_EMAIL = "admin@local.test";
export function localDemoPassword() {
  return process.env.DEMO_PASSWORD || "demo1234!";
}
export const LOCAL_ACCOUNTS = [
  { email: LOCAL_SYSADMIN_EMAIL, role: "시스템 관리자" },
  { email: DEMO_ADMIN_EMAIL, role: "기관관리자" },
  { email: DEMO_STAFF_EMAIL, role: "담당강사" },
];

const g = globalThis as unknown as { __bhLocal?: { data: StoreData; batch: number } | null; __bhLocalInit?: Promise<StoreData> };

export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
}
export function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function persist() {
  const s = g.__bhLocal;
  if (!s || s.batch > 0) return;
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(s.data));
  renameSync(tmp, DB_FILE);
}

/** 저장소 (최초 호출 시 파일을 읽거나 새로 만든다) */
export function getStore(): Promise<StoreData> {
  if (g.__bhLocal) return Promise.resolve(g.__bhLocal.data);
  if (!g.__bhLocalInit) {
    g.__bhLocalInit = init().catch((e) => {
      g.__bhLocalInit = undefined;
      g.__bhLocal = null;
      throw e;
    });
  }
  return g.__bhLocalInit;
}

async function init(): Promise<StoreData> {
  if (!existsSync(DB_FILE) && existsSync(DEMO_SNAPSHOT)) {
    mkdirSync(DATA_DIR, { recursive: true });
    copyFileSync(DEMO_SNAPSHOT, DB_FILE);
  }
  if (existsSync(DB_FILE)) {
    const data = JSON.parse(readFileSync(DB_FILE, "utf8")) as StoreData;
    g.__bhLocal = { data, batch: 0 };
    if (upgrade(data)) persist();
    return data;
  }
  const schema = getSchema();
  const data: StoreData = {
    version: 1,
    secret: randomBytes(32).toString("hex"),
    tables: Object.fromEntries(Object.keys(schema).map((t) => [t, []])),
    auth_users: [],
    seq: {},
  };
  g.__bhLocal = { data, batch: 1 }; // 시드 중에는 파일 쓰기를 모아서 한 번에

  // 1. 마스터 데이터 (감사로그 없이 직접 적재)
  for (const { table, rows } of parseMasterData()) {
    for (const r of rows) {
      const res = withDefaults(schema[table], r);
      if ("error" in res) throw new Error(res.error);
      data.tables[table].push(res.row);
    }
  }

  const password = localDemoPassword();
  // 2. 시스템 관리자
  const adminId = randomUUID();
  data.auth_users.push({ id: adminId, email: LOCAL_SYSADMIN_EMAIL, password_hash: hashPassword(password), user_metadata: {}, created_at: nowIso() });
  const u = withDefaults(schema.users, { id: adminId, role: "system_admin", name: "시스템 관리자", email: LOCAL_SYSADMIN_EMAIL });
  if ("row" in u) data.tables.users.push(u.row);

  // 3. 데모 기관·계정·회원 (scripts/seed-demo.ts 와 같은 생성기)
  const { createLocalAdminClient } = await import("./client");
  await seedDemo(createLocalAdminClient() as unknown as DemoDb, { password });

  g.__bhLocal.batch = 0;
  persist();
  console.log(`[local] 로컬 데이터 생성: ${DB_FILE}`);
  return data;
}

/**
 * 이전에 만든 저장소 파일을 새 스키마에 맞춘다 (마이그레이션과 같은 처리).
 * - 새 테이블·컬럼 추가
 * - memberships: 기존 기관 사용자의 소속을 옮긴다 (20261219000005_memberships.sql)
 */
function upgrade(data: StoreData): boolean {
  const schema = getSchema();
  let changed = false;
  for (const t of Object.keys(schema)) {
    if (!data.tables[t]) {
      data.tables[t] = [];
      changed = true;
    }
    // 새로 추가된 컬럼 (예: organizations.contact_name) 은 NULL 로 채운다
    for (const c of schema[t].columns) {
      for (const r of data.tables[t]) {
        if (!(c.name in r)) {
          r[c.name] = null;
          changed = true;
        }
      }
    }
  }
  if (data.tables.memberships.length === 0) {
    for (const u of data.tables.users) {
      if ((u.role === "org_admin" || u.role === "staff") && u.organization_id) {
        const m = withDefaults(schema.memberships, { user_id: u.id, organization_id: u.organization_id, role: u.role });
        if ("row" in m) data.tables.memberships.push(m.row);
        changed = true;
      }
    }
  }
  return changed;
}

/** 여러 쓰기를 한 번의 파일 저장으로 묶는다 */
export function beginBatch() {
  if (g.__bhLocal) g.__bhLocal.batch++;
}
export function endBatch() {
  if (g.__bhLocal) {
    g.__bhLocal.batch = Math.max(0, g.__bhLocal.batch - 1);
    persist();
  }
}
