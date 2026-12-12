-- =====================================================================
-- Brain Health MVP v1.0 : 스키마
-- 명세서 7장 테이블 + 개발계획서 5.5 설계 결정
-- 모든 기관 데이터 테이블은 organization_id 필수 (RLS 테넌트 격리)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 기관 / 사용자
-- ---------------------------------------------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  org_type      text not null check (org_type in ('senior_welfare','public_health','day_care','health_promotion','other')),
  address       text,
  phone         text,
  status        text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  logo_path     text,
  approved_at   timestamptz,
  approved_by   uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.users (
  id               uuid primary key references auth.users(id) on delete cascade,
  organization_id  uuid references public.organizations(id),
  role             text not null check (role in ('system_admin','org_admin','staff')),
  name             text not null,
  email            text not null,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- 시스템 관리자는 기관에 소속되지 않는다. 기관 사용자는 반드시 소속 기관이 있다.
  constraint users_org_role_chk check (
    (role = 'system_admin' and organization_id is null) or
    (role in ('org_admin','staff') and organization_id is not null)
  )
);
create index on public.users (organization_id);

-- ---------------------------------------------------------------------
-- 회원
-- ---------------------------------------------------------------------
create table public.members (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations(id),
  member_no               text not null,
  name                    text not null,
  birth_date              date not null,
  sex                     text not null check (sex in ('M','F')),
  height_cm               numeric(5,1) check (height_cm between 100 and 220),
  weight_kg               numeric(5,1) check (weight_kg between 25 and 200),
  education_years         integer check (education_years between 0 and 30),
  subjective_cognitive_complaint boolean,
  status                  text not null default 'active' check (status in ('active','dormant','ended')),
  registered_at           date not null default current_date,
  program_label           text,
  staff_id                uuid references public.users(id),
  created_by              uuid references public.users(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (organization_id, member_no)
);
create index on public.members (organization_id, name);

-- 건강정보: 수정 시 새 행을 추가하고 최신 행을 사용한다 (이력 보존)
create table public.health_profiles (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id),
  member_id                uuid not null references public.members(id) on delete cascade,
  conditions               text,
  medications              text,
  pain                     text,
  surgery_history          text,
  fall_history             boolean,
  fall_count_12m           integer check (fall_count_12m between 0 and 50),
  assistive_device         text check (assistive_device in ('none','cane','walker','wheelchair','other')),
  exercise_restrictions    text,
  restriction_tags         text[] not null default '{}',
  requires_medical_review  boolean not null default false,
  activity_level           text check (activity_level in ('low','moderate','high')),
  exercise_experience      text,
  created_by               uuid references public.users(id),
  created_at               timestamptz not null default now()
);
create index on public.health_profiles (member_id, created_at desc);

-- 개인정보 동의: 동의·철회를 모두 새 행으로 기록한다
create table public.consents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  member_id        uuid not null references public.members(id) on delete cascade,
  consent_type     text not null check (consent_type in ('personal','sensitive')),
  granted          boolean not null,
  method           text check (method in ('paper','tablet','guardian')),
  note             text,
  recorded_by      uuid references public.users(id),
  recorded_at      timestamptz not null default now()
);
create index on public.consents (member_id, consent_type, recorded_at desc);

-- ---------------------------------------------------------------------
-- 측정·평가
-- ---------------------------------------------------------------------
create table public.assessment_types (
  code           text primary key,
  name           text not null,
  category       text not null check (category in ('brain','muscle','mobility','balance','motor_cognitive','aerobic','body_composition')),
  unit           text not null,
  direction      smallint not null check (direction in (1,-1)),
  min_value      numeric,
  max_value      numeric,
  priority       text not null check (priority in ('P0','P1')),
  active         boolean not null default true,
  display_order  integer not null default 0,
  description    text
);

create table public.assessment_sessions (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations(id),
  member_id            uuid not null references public.members(id) on delete cascade,
  session_type         text not null check (session_type in ('pre','mid','post')),
  baseline_session_id  uuid references public.assessment_sessions(id),
  program_id           uuid,
  assessed_at          date not null,
  location             text,
  assessor_id          uuid references public.users(id),
  staff_comment        text,
  created_by           uuid references public.users(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint baseline_only_for_followup check (session_type <> 'pre' or baseline_session_id is null)
);
create index on public.assessment_sessions (member_id, assessed_at desc);

-- 평가 원자료: 수정 시 기존 행은 is_current=false, 새 버전 행 추가
create table public.assessment_results (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  session_id       uuid not null references public.assessment_sessions(id) on delete cascade,
  type_code        text not null references public.assessment_types(code),
  status           text not null check (status in ('completed','stopped','not_done','retest_needed')),
  value            numeric,          -- 대표값 (미실시·중단 시 NULL, 절대 0으로 대체하지 않음)
  details          jsonb not null default '{}'::jsonb,   -- 시행별 원자료·하위 항목·자동 계산값
  protocol         jsonb not null default '{}'::jsonb,   -- 장비, 방법, 거리, 보조기, 검사 버전 등
  version          integer not null default 1,
  is_current       boolean not null default true,
  created_by       uuid references public.users(id),
  created_at       timestamptz not null default now(),
  constraint value_null_unless_completed check (status = 'completed' or value is null)
);
create unique index assessment_results_current_uq on public.assessment_results (session_id, type_code) where is_current;

-- 평가 기준 DB (명세서 4.1)
create table public.reference_standards (
  id                 uuid primary key default gen_random_uuid(),
  metric_code        text not null,
  reference_version  text not null,
  label              text not null,
  age_min            integer,
  age_max            integer,
  sex                text check (sex in ('M','F')),
  education_min      integer,
  education_max      integer,
  cutoff_value       numeric,
  comparison         text check (comparison in ('lt','le','gt','ge')),  -- 이 조건이면 "관리 필요"
  direction          smallint not null check (direction in (1,-1)),
  reference_type     text not null check (reference_type in ('screening','norm','change')),
  mdc                numeric,
  mcid               numeric,
  source             text,
  validation_status  text not null default 'draft' check (validation_status in ('draft','approved','retired')),
  note               text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index on public.reference_standards (metric_code, validation_status);

create table public.analysis_results (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations(id),
  session_id         uuid not null references public.assessment_sessions(id) on delete cascade,
  member_id          uuid not null references public.members(id) on delete cascade,
  age_at_assessment  integer not null,
  metrics            jsonb not null,     -- 지표별 값 스냅샷
  findings           jsonb not null,     -- 지표별 적용 기준·판정
  cognitive_status   text not null check (cognitive_status in ('vulnerable','normal','unknown')),
  physical_status    text not null check (physical_status in ('vulnerable','normal','unknown')),
  function_type      text check (function_type in ('A','B','C','D')),
  hold_reasons       text[] not null default '{}',
  priorities         text[] not null default '{}',
  safety_flags       jsonb not null default '[]'::jsonb,
  uses_draft_standards boolean not null default false,
  engine_version     text not null,
  is_current         boolean not null default true,
  created_by         uuid references public.users(id),
  created_at         timestamptz not null default now()
);
create unique index analysis_results_current_uq on public.analysis_results (session_id) where is_current;

-- ---------------------------------------------------------------------
-- 운동 콘텐츠 / 추천
-- ---------------------------------------------------------------------
create table public.exercise_library (
  id                    uuid primary key default gen_random_uuid(),
  exercise_code         text not null unique,
  name                  text not null,
  category              text not null check (category in ('BRAIN','MUSCLE','DUAL','COMMON')),
  subcategory           text not null,
  target_function       text,
  assessment_mapping    text[] not null default '{}',
  difficulty_level      smallint not null check (difficulty_level between 1 and 3),
  position              text not null check (position in ('seated','standing','floor','walking')),
  movement_type         text,
  cognitive_task        text,
  equipment             text,
  duration_min          integer,
  repetition            integer,
  sets                  integer,
  intensity             text,
  rest_time_sec         integer,
  safety_condition      text,
  contraindication_tags text[] not null default '{}',
  progression           text,
  regression            text,
  media_url             text,
  description           text,
  evidence_source       text,
  approval_status       text not null default 'draft' check (approval_status in ('draft','approved','retired')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table public.recommendation_rules (
  id               uuid primary key default gen_random_uuid(),
  rule_version     text not null,
  rule_kind        text not null check (rule_kind in ('type_template','finding_addon')),
  condition_key    text not null,     -- type_template: 'A'..'D' / finding_addon: 지표 코드
  goal             text not null,
  slots            jsonb not null,    -- [{slot, subcategory, count}]
  priority         integer not null default 100,
  approval_status  text not null default 'draft' check (approval_status in ('draft','approved','retired')),
  note             text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.exercise_plans (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id),
  member_id           uuid not null references public.members(id) on delete cascade,
  analysis_id         uuid references public.analysis_results(id),
  function_type       text check (function_type in ('A','B','C','D')),
  goal                text,
  duration_weeks      integer not null check (duration_weeks in (4,8,12)),
  sessions_per_week   integer not null default 2 check (sessions_per_week between 1 and 7),
  status              text not null default 'draft' check (status in ('draft','approved','archived')),
  rule_version        text,
  rationale           jsonb not null default '[]'::jsonb,
  uses_draft_content  boolean not null default false,
  staff_note          text,
  supersedes_plan_id  uuid references public.exercise_plans(id),
  approved_by         uuid references public.users(id),
  approved_at         timestamptz,
  created_by          uuid references public.users(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index on public.exercise_plans (member_id, created_at desc);

create table public.exercise_plan_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  plan_id          uuid not null references public.exercise_plans(id) on delete cascade,
  exercise_id      uuid not null references public.exercise_library(id),
  slot             text not null check (slot in ('warmup','main','cooldown')),
  order_no         integer not null,
  sets             integer,
  repetition       integer,
  duration_min     integer,
  intensity        text,
  note             text
);
create index on public.exercise_plan_items (plan_id, order_no);

-- ---------------------------------------------------------------------
-- 프로그램 운영
-- ---------------------------------------------------------------------
create table public.programs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  name             text not null,
  description      text,
  start_date       date not null,
  end_date         date not null,
  staff_id         uuid references public.users(id),
  status           text not null default 'active' check (status in ('planned','active','completed')),
  created_by       uuid references public.users(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint program_dates_chk check (end_date >= start_date)
);

alter table public.assessment_sessions
  add constraint assessment_sessions_program_fk foreign key (program_id) references public.programs(id);

create table public.program_members (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  program_id       uuid not null references public.programs(id) on delete cascade,
  member_id        uuid not null references public.members(id) on delete cascade,
  joined_at        date not null default current_date,
  status           text not null default 'active' check (status in ('active','dropped','completed')),
  dropped_at       date,
  drop_reason      text,
  unique (program_id, member_id)
);

create table public.attendance (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations(id),
  program_id         uuid not null references public.programs(id) on delete cascade,
  program_member_id  uuid not null references public.program_members(id) on delete cascade,
  session_date       date not null,
  status             text not null check (status in ('present','absent','excused')),
  note               text,
  recorded_by        uuid references public.users(id),
  recorded_at        timestamptz not null default now(),
  unique (program_member_id, session_date)
);

create table public.exercise_logs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  member_id        uuid not null references public.members(id) on delete cascade,
  program_id       uuid references public.programs(id),
  plan_id          uuid references public.exercise_plans(id),
  exercise_id      uuid references public.exercise_library(id),
  log_date         date not null,
  performed        boolean not null,
  duration_min     integer check (duration_min between 0 and 300),
  repetitions      integer check (repetitions between 0 and 1000),
  sets             integer check (sets between 0 and 50),
  rpe              integer check (rpe between 0 and 10),
  difficulty       text check (difficulty in ('easy','ok','hard')),
  pain             integer check (pain between 0 and 10),
  note             text,
  recorded_by      uuid references public.users(id),
  recorded_at      timestamptz not null default now()
);
create index on public.exercise_logs (member_id, log_date desc);

-- ---------------------------------------------------------------------
-- 보고서 / 감사로그
-- ---------------------------------------------------------------------
create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id),
  report_type      text not null check (report_type in ('individual','plan','organization','organization_csv')),
  member_id        uuid references public.members(id) on delete set null,
  session_id       uuid references public.assessment_sessions(id) on delete set null,
  plan_id          uuid references public.exercise_plans(id) on delete set null,
  program_id       uuid references public.programs(id) on delete set null,
  params           jsonb not null default '{}'::jsonb,
  generated_by     uuid references public.users(id),
  generated_at     timestamptz not null default now()
);

create table public.audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid,
  actor_id         uuid,
  action           text not null check (action in ('select','insert','update','delete','print','export','approve')),
  table_name       text not null,
  record_id        text,
  old_data         jsonb,
  new_data         jsonb,
  detail           jsonb,
  created_at       timestamptz not null default now()
);
create index on public.audit_logs (organization_id, created_at desc);

-- updated_at 자동 갱신
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['organizations','users','members','assessment_sessions','reference_standards',
                           'exercise_library','recommendation_rules','exercise_plans','programs']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;
