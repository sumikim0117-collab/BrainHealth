import "server-only";
/**
 * 로컬 모드(LOCAL_MODE=true) 전용: supabase/migrations 의 SQL(테이블 정의·마스터 데이터)을 읽어
 * 테이블 컬럼·기본값·외래키와 마스터 데이터를 얻는다. DB 연동 전 임시 실행용.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export type Row = Record<string, unknown>;

export interface Column {
  name: string;
  isArray: boolean;
  isJson: boolean;
  identity: boolean;
  default?: string; // SQL 기본값 원문
  ref?: { table: string; column: string };
}

export interface Table {
  name: string;
  pk: string;
  columns: Column[];
}

const MIG_DIR = join(process.cwd(), "supabase", "migrations");
const readSql = (f: string) => readFileSync(join(MIG_DIR, f), "utf8");

let cached: Record<string, Table> | null = null;

export function getSchema(): Record<string, Table> {
  if (cached) return cached;
  // 테이블을 만드는 마이그레이션 (memberships: 강사 여러 기관 소속)
  const sql = ["20261205000001_init_schema.sql", "20261219000005_memberships.sql"].map(readSql).join("\n");
  const tables: Record<string, Table> = {};
  for (const m of sql.matchAll(/create table public\.(\w+) \(([\s\S]*?)\n\);/g)) {
    const columns: Column[] = [];
    let pk = "id";
    for (const raw of m[2].split("\n")) {
      const line = raw.replace(/--.*$/, "").trim().replace(/,$/, "");
      if (!line || /^(constraint|unique|primary key|check|\(|\))/i.test(line)) continue;
      const cm = line.match(/^(\w+)\s+([a-z]+(?:\(\d+(?:,\d+)?\))?(?:\[\])?)(.*)$/i);
      if (!cm) continue;
      const [, name, type, rest] = cm;
      const col: Column = {
        name,
        isArray: type.endsWith("[]"),
        isJson: type === "jsonb",
        identity: /generated always as identity/i.test(rest),
      };
      const d = rest.match(/\bdefault\s+('(?:[^']|'')*'(?:::\w+)?|[^\s,]+)/i);
      if (d) col.default = d[1];
      const r = rest.match(/references\s+public\.(\w+)\((\w+)\)/i);
      if (r) col.ref = { table: r[1], column: r[2] };
      if (/primary key/i.test(rest)) pk = name;
      columns.push(col);
    }
    tables[m[1]] = { name: m[1], pk, columns };
  }
  // alter table public.t add column col type ... (이후 마이그레이션의 컬럼 추가)
  const extra = ["20261219000007_org_contact_name.sql"].map(readSql).join("\n");
  for (const m of extra.matchAll(/alter table public\.(\w+) add column (\w+) ([a-z]+(?:\[\])?)([^;]*);/gi)) {
    const t = tables[m[1]];
    if (!t || t.columns.some((c) => c.name === m[2])) continue;
    const col: Column = { name: m[2], isArray: m[3].endsWith("[]"), isJson: m[3] === "jsonb", identity: false };
    const d = m[4].match(/\bdefault\s+('(?:[^']|'')*'(?:::\w+)?|[^\s,]+)/i);
    if (d) col.default = d[1];
    t.columns.push(col);
  }
  // alter table ... add constraint ... foreign key (col) references public.t(col)
  for (const m of sql.matchAll(/alter table public\.(\w+)\s+add constraint \w+ foreign key \((\w+)\) references public\.(\w+)\((\w+)\)/g)) {
    const col = tables[m[1]]?.columns.find((c) => c.name === m[2]);
    if (col) col.ref = { table: m[3], column: m[4] };
  }
  cached = tables;
  return tables;
}

export function nowIso() {
  return new Date().toISOString();
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function evalDefault(col: Column): unknown {
  const d = col.default;
  if (d === undefined) return null;
  if (d === "gen_random_uuid()") return randomUUID();
  if (d === "now()") return nowIso();
  if (d === "current_date") return today();
  if (d === "true") return true;
  if (d === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(d)) return Number(d);
  const s = d.match(/^'((?:[^']|'')*)'(?:::(\w+))?$/);
  if (s) {
    const text = s[1].replace(/''/g, "'");
    if (col.isJson) return JSON.parse(text);
    if (col.isArray) return text === "{}" ? [] : text.replace(/^\{|\}$/g, "").split(",");
    return text;
  }
  return null;
}

/** 컬럼 기본값·NULL을 채운 새 행. 알 수 없는 컬럼이 있으면 오류 메시지를 돌려준다. */
export function withDefaults(table: Table, input: Row): { row: Row } | { error: string } {
  const known = new Set(table.columns.map((c) => c.name));
  for (const k of Object.keys(input)) {
    if (!known.has(k)) return { error: `Could not find the '${k}' column of '${table.name}'` };
  }
  const row: Row = {};
  for (const c of table.columns) {
    if (c.identity) continue;
    row[c.name] = input[c.name] !== undefined ? input[c.name] : evalDefault(c);
  }
  return { row };
}

// ---------------------------------------------------------------------
// 마스터 데이터 (20261205000003_master_data.sql 의 insert 문)
// ---------------------------------------------------------------------
export function parseMasterData(): { table: string; rows: Row[] }[] {
  const sql = readSql("20261205000003_master_data.sql");
  const schema = getSchema();
  const out: { table: string; rows: Row[] }[] = [];
  const re = /insert into public\.(\w+)\s*\(([^)]*)\)\s*values/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) {
    const table = m[1];
    const cols = m[2].split(",").map((s) => s.trim());
    const { tuples, end } = parseTuples(sql, re.lastIndex);
    re.lastIndex = end;
    const jsonCols = new Set(schema[table].columns.filter((c) => c.isJson).map((c) => c.name));
    out.push({
      table,
      rows: tuples.map((t) => Object.fromEntries(cols.map((c, i) => [c, jsonCols.has(c) && typeof t[i] === "string" ? JSON.parse(t[i] as string) : t[i]]))),
    });
  }
  return out;
}

function parseTuples(src: string, pos: number): { tuples: unknown[][]; end: number } {
  const tuples: unknown[][] = [];
  let i = pos;
  const skip = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith("--", i)) {
        while (i < src.length && src[i] !== "\n") i++;
      } else break;
    }
  };
  const castSuffix = () => {
    if (src.startsWith("::", i)) {
      i += 2;
      while (i < src.length && /[\w\[\]]/.test(src[i])) i++;
    }
  };
  const str = (): string => {
    i++; // '
    let s = "";
    for (;;) {
      if (src[i] === "'" && src[i + 1] === "'") {
        s += "'";
        i += 2;
      } else if (src[i] === "'") {
        i++;
        return s;
      } else s += src[i++];
    }
  };
  const value = (): unknown => {
    skip();
    if (src[i] === "'") {
      const s = str();
      castSuffix();
      return s;
    }
    if (src.startsWith("array[", i)) {
      i += 6;
      const arr: unknown[] = [];
      skip();
      while (src[i] !== "]") {
        arr.push(value());
        skip();
        if (src[i] === ",") i++;
        skip();
      }
      i++;
      castSuffix();
      return arr;
    }
    const tok = src.slice(i).match(/^[^\s,)]+/)![0];
    i += tok.length;
    if (tok === "null") return null;
    if (tok === "true") return true;
    if (tok === "false") return false;
    return Number(tok);
  };
  for (;;) {
    skip();
    if (src[i] !== "(") break;
    i++;
    const t: unknown[] = [];
    for (;;) {
      t.push(value());
      skip();
      if (src[i] === ",") {
        i++;
        continue;
      }
      if (src[i] === ")") {
        i++;
        break;
      }
      throw new Error(`master data parse error near: ${src.slice(i, i + 40)}`);
    }
    tuples.push(t);
    skip();
    if (src[i] === ",") i++;
    else break;
  }
  return { tuples, end: i };
}
