import { z } from "zod";

/** 빈 문자열을 undefined로 바꾼 뒤 숫자 범위 검증 (ASM-004 단위·범위 검증) */
export const optNum = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z
      .number({ invalid_type_error: `${label}: 숫자를 입력하세요.` })
      .min(min, `${label}: ${min} 이상이어야 합니다.`)
      .max(max, `${label}: ${max} 이하여야 합니다.`)
      .optional(),
  );

export const reqNum = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z
      .number({ required_error: `${label}을(를) 입력하세요.`, invalid_type_error: `${label}: 숫자를 입력하세요.` })
      .min(min, `${label}: ${min} 이상이어야 합니다.`)
      .max(max, `${label}: ${max} 이하여야 합니다.`),
  );

export const optStr = (max = 1000) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const dateStr = (label: string) =>
  z.string({ required_error: `${label}을(를) 입력하세요.` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} 형식이 올바르지 않습니다.`);

export function firstError(e: z.ZodError): string {
  return e.issues[0]?.message ?? "입력값을 확인하세요.";
}

export function nullIfUndef<T>(v: T | undefined): T | null {
  return v === undefined ? null : v;
}
