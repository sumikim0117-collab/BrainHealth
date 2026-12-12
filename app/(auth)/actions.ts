"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/components/forms";

const loginSchema = z.object({
  email: z.string().email("이메일 형식이 올바르지 않습니다."),
  password: z.string().min(1, "비밀번호를 입력하세요."),
});

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "이메일 또는 비밀번호가 올바르지 않습니다." };
  redirect("/");
}

const signupSchema = z
  .object({
    org_name: z.string().trim().min(2, "기관명을 입력하세요.").max(200),
    org_type: z.enum(["senior_welfare", "public_health", "day_care", "health_promotion", "other"]),
    org_address: z.string().trim().max(300).optional(),
    org_phone: z.string().trim().max(50).optional(),
    user_name: z.string().trim().min(1, "관리자 이름을 입력하세요.").max(100),
    email: z.string().email("이메일 형식이 올바르지 않습니다."),
    password: z
      .string()
      .min(10, "비밀번호는 10자 이상이어야 합니다.")
      .regex(/[A-Za-z]/, "비밀번호에 영문자를 포함하세요.")
      .regex(/[0-9]/, "비밀번호에 숫자를 포함하세요."),
    password_confirm: z.string(),
  })
  .refine((v) => v.password === v.password_confirm, { message: "비밀번호 확인이 일치하지 않습니다." });

/** ORG-001: 기관 가입. DB 트리거가 '승인 대기' 기관과 기관 관리자 계정을 만든다. */
export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, password_confirm: _pc, ...meta } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { signup_kind: "organization", ...meta } },
  });
  if (error) return { error: `가입하지 못했습니다: ${error.message}` };
  if (!data.session) {
    return { ok: "가입 신청이 접수되었습니다. 이메일 인증 후 로그인하세요. 시스템 관리자 승인 후 이용할 수 있습니다." };
  }
  redirect("/pending");
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
