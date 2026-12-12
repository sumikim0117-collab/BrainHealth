export const ORG_TYPE_LABELS: Record<string, string> = {
  senior_welfare: "노인복지관",
  public_health: "보건소",
  day_care: "주간보호센터",
  health_promotion: "시니어 건강증진기관",
  other: "기타",
};

export const ORG_STATUS_LABELS: Record<string, string> = {
  pending: "승인 대기",
  approved: "승인",
  rejected: "반려",
  suspended: "이용 중지",
};

export const ROLE_LABELS: Record<string, string> = {
  system_admin: "시스템 관리자",
  org_admin: "기관 관리자",
  staff: "기관 담당자",
};

export const MEMBER_STATUS_LABELS: Record<string, string> = {
  active: "활동",
  dormant: "휴면",
  ended: "종료",
};

export const SEX_LABELS: Record<string, string> = { M: "남성", F: "여성" };

export const SESSION_TYPE_LABELS: Record<string, string> = { pre: "사전", mid: "중간", post: "사후" };

export const RESULT_STATUS_LABELS: Record<string, string> = {
  completed: "완료",
  stopped: "중단",
  not_done: "미실시",
  retest_needed: "재측정 필요",
};

export const ASSISTIVE_LABELS: Record<string, string> = {
  none: "없음",
  cane: "지팡이",
  walker: "보행기",
  wheelchair: "휠체어",
  other: "기타",
};

export const ACTIVITY_LABELS: Record<string, string> = { low: "낮음", moderate: "보통", high: "높음" };

export const PLAN_STATUS_LABELS: Record<string, string> = { draft: "검토 중(초안)", approved: "승인", archived: "보관" };

export const ATTENDANCE_LABELS: Record<string, string> = { present: "출석", absent: "결석", excused: "사유 결석" };

export const PROGRAM_MEMBER_STATUS_LABELS: Record<string, string> = { active: "참여 중", dropped: "중도탈락", completed: "수료" };

export const SLOT_LABELS: Record<string, string> = { warmup: "준비운동", main: "본운동", cooldown: "정리운동" };

export const CATEGORY_LABELS: Record<string, string> = {
  BRAIN: "BRAIN",
  MUSCLE: "MUSCLE",
  DUAL: "BRAIN × MUSCLE",
  COMMON: "COMMON",
};

export const POSITION_LABELS: Record<string, string> = { seated: "앉아서", standing: "서서", floor: "바닥", walking: "걸으며" };

export const APPROVAL_LABELS: Record<string, string> = { draft: "미승인(초안)", approved: "승인", retired: "폐기" };

export const DIFFICULTY_LABELS: Record<string, string> = { easy: "쉬움", ok: "적당", hard: "어려움" };

export const STATUS_LABELS_FUNCTIONAL: Record<string, string> = { vulnerable: "관리 필요", normal: "양호", unknown: "판정 보류" };

/** 관리 방향 문구 (명세서 6.4 매칭 규칙 초안 기반, 전문가 검토 필요) */
export const MANAGEMENT_DIRECTION: Record<string, string> = {
  cognition: "인지 자극 활동과 복합운동을 함께 실시하고, 필요하면 추가 평가를 연계합니다.",
  strength: "전신 저항운동과 하지 저항운동, 일상 동작 중심의 기능적 움직임을 실시합니다.",
  gait: "보행 연습, 하지 근력, 방향전환·동적 균형 운동으로 이동능력을 관리합니다.",
  balance: "지지물을 이용한 균형 운동부터 단계적으로 난이도를 높입니다.",
  dual_task: "인지과제와 움직임을 결합한 복합훈련을 쉬운 단계부터 실시합니다.",
  maintenance: "복합운동과 고도화된 인지운동으로 현재 기능을 유지합니다.",
};

export const NON_DIAGNOSTIC_NOTICE =
  "본 결과는 건강증진 프로그램 운영을 위한 참고 자료이며 의학적 진단이 아닙니다. 치매·근감소증 등 질환 여부는 의료기관에서 확인하시기 바랍니다.";

/** 화면·출력용 날짜 표기 YYYY.MM.DD (디자인 시스템) */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  return d.slice(0, 10).replace(/-/g, ".");
}
