-- =====================================================================
-- Brain Health MVP v1.0 : 보안 (테넌트 무결성, RLS, 감사로그, 가입 트리거)
-- 개발계획서 5.5, 8장
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 테넌트 무결성: 자식 행은 부모와 같은 기관이어야 한다 (복합 FK)
-- ---------------------------------------------------------------------
alter table public.members             add constraint members_id_org_uq unique (id, organization_id);
alter table public.assessment_sessions add constraint sessions_id_org_uq unique (id, organization_id);
alter table public.exercise_plans      add constraint plans_id_org_uq unique (id, organization_id);
alter table public.programs            add constraint programs_id_org_uq unique (id, organization_id);
alter table public.program_members     add constraint pm_id_org_uq unique (id, organization_id);
alter table public.analysis_results    add constraint analysis_id_org_uq unique (id, organization_id);

alter table public.health_profiles     add constraint hp_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.consents            add constraint cs_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.assessment_sessions add constraint as_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.assessment_sessions add constraint as_base_org_fk    foreign key (baseline_session_id, organization_id) references public.assessment_sessions (id, organization_id);
alter table public.assessment_sessions add constraint as_program_org_fk foreign key (program_id, organization_id) references public.programs (id, organization_id);
alter table public.assessment_results  add constraint ar_session_org_fk foreign key (session_id, organization_id) references public.assessment_sessions (id, organization_id);
alter table public.analysis_results    add constraint an_session_org_fk foreign key (session_id, organization_id) references public.assessment_sessions (id, organization_id);
alter table public.analysis_results    add constraint an_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.exercise_plans      add constraint ep_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.exercise_plans      add constraint ep_analysis_org_fk foreign key (analysis_id, organization_id) references public.analysis_results (id, organization_id);
alter table public.exercise_plan_items add constraint epi_plan_org_fk   foreign key (plan_id, organization_id)    references public.exercise_plans (id, organization_id);
alter table public.program_members     add constraint pm_program_org_fk foreign key (program_id, organization_id) references public.programs (id, organization_id);
alter table public.program_members     add constraint pm_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.attendance          add constraint at_pm_org_fk      foreign key (program_member_id, organization_id) references public.program_members (id, organization_id);
alter table public.attendance          add constraint at_program_org_fk foreign key (program_id, organization_id) references public.programs (id, organization_id);
alter table public.exercise_logs       add constraint el_member_org_fk  foreign key (member_id, organization_id)  references public.members (id, organization_id);
alter table public.exercise_logs       add constraint el_program_org_fk foreign key (program_id, organization_id) references public.programs (id, organization_id);
alter table public.exercise_logs       add constraint el_plan_org_fk    foreign key (plan_id, organization_id)    references public.exercise_plans (id, organization_id);

-- ---------------------------------------------------------------------
-- 2. 권한 헬퍼 함수 (security definer: RLS 재귀 방지)
-- ---------------------------------------------------------------------
-- 승인된 기관의 활성 기관 사용자일 때만 기관 ID를 돌려준다. 시스템 관리자는 NULL.
create or replace function public.app_current_org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.organization_id
  from public.users u
  join public.organizations o on o.id = u.organization_id
  where u.id = auth.uid() and u.active and o.status = 'approved'
    and u.role in ('org_admin','staff')
$$;

-- 승인 여부와 관계없이 소속 기관 ID (승인 대기 화면용)
create or replace function public.app_user_org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.users where id = auth.uid()
$$;

create or replace function public.app_current_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.users where id = auth.uid() and active
$$;

create or replace function public.app_is_system_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'system_admin' from public.users where id = auth.uid() and active), false)
$$;

-- 최신 민감정보 동의가 '동의' 상태인지
create or replace function public.app_has_sensitive_consent(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.granted from public.consents c
    where c.member_id = p_member and c.consent_type = 'sensitive'
    order by c.recorded_at desc limit 1
  ), false)
$$;

-- ---------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------
alter table public.organizations        enable row level security;
alter table public.users                enable row level security;
alter table public.members              enable row level security;
alter table public.health_profiles      enable row level security;
alter table public.consents             enable row level security;
alter table public.assessment_types     enable row level security;
alter table public.assessment_sessions  enable row level security;
alter table public.assessment_results   enable row level security;
alter table public.reference_standards  enable row level security;
alter table public.analysis_results     enable row level security;
alter table public.exercise_library     enable row level security;
alter table public.recommendation_rules enable row level security;
alter table public.exercise_plans       enable row level security;
alter table public.exercise_plan_items  enable row level security;
alter table public.programs             enable row level security;
alter table public.program_members      enable row level security;
alter table public.attendance           enable row level security;
alter table public.exercise_logs        enable row level security;
alter table public.reports              enable row level security;
alter table public.audit_logs           enable row level security;

-- 기관
create policy org_select on public.organizations for select to authenticated
  using (id = (select public.app_user_org_id()) or (select public.app_is_system_admin()));
create policy org_update on public.organizations for update to authenticated
  using ((id = (select public.app_current_org_id()) and (select public.app_current_role()) = 'org_admin')
         or (select public.app_is_system_admin()))
  with check ((id = (select public.app_current_org_id()) and (select public.app_current_role()) = 'org_admin')
         or (select public.app_is_system_admin()));

-- 승인 상태는 시스템 관리자(또는 서비스 키)만 바꿀 수 있다
create or replace function public.organizations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.app_is_system_admin() then
    if new.status is distinct from old.status
       or new.approved_at is distinct from old.approved_at
       or new.approved_by is distinct from old.approved_by then
      raise exception '기관 승인 상태는 시스템 관리자만 변경할 수 있습니다';
    end if;
  end if;
  return new;
end $$;
create trigger organizations_guard before update on public.organizations
  for each row execute function public.organizations_guard();

-- 사용자 계정
create policy users_select on public.users for select to authenticated
  using (id = auth.uid()
         or organization_id = (select public.app_current_org_id())
         or (select public.app_is_system_admin()));
create policy users_update on public.users for update to authenticated
  using (organization_id = (select public.app_current_org_id()) and (select public.app_current_role()) = 'org_admin')
  with check (organization_id = (select public.app_current_org_id()) and role in ('org_admin','staff'));
-- 계정 생성은 서버의 서비스 키(담당자 생성) 또는 가입 트리거로만 한다

-- 기관 데이터 테이블: 승인된 소속 기관 사용자만. 시스템 관리자는 접근 불가 (명세서 4장)
do $$
declare t text;
begin
  foreach t in array array['members','health_profiles','consents','assessment_sessions','assessment_results',
                           'analysis_results','exercise_plans','exercise_plan_items','programs',
                           'program_members','attendance','exercise_logs','reports']
  loop
    execute format($f$create policy %I on public.%I for select to authenticated
                     using (organization_id = (select public.app_current_org_id()))$f$, t || '_select', t);
    execute format($f$create policy %I on public.%I for update to authenticated
                     using (organization_id = (select public.app_current_org_id()))
                     with check (organization_id = (select public.app_current_org_id()))$f$, t || '_update', t);
  end loop;

  -- 일반 insert (동의 조건이 없는 테이블)
  foreach t in array array['members','consents','assessment_results','analysis_results','exercise_plans',
                           'exercise_plan_items','programs','program_members','attendance','exercise_logs','reports']
  loop
    execute format($f$create policy %I on public.%I for insert to authenticated
                     with check (organization_id = (select public.app_current_org_id()))$f$, t || '_insert', t);
  end loop;

  -- 삭제 허용 테이블 (편집 성격의 데이터만)
  foreach t in array array['exercise_plan_items','program_members','attendance']
  loop
    execute format($f$create policy %I on public.%I for delete to authenticated
                     using (organization_id = (select public.app_current_org_id()))$f$, t || '_delete', t);
  end loop;
end $$;

-- 건강정보·평가 회차는 민감정보 동의가 있어야 입력할 수 있다 (MEM-007)
create policy health_profiles_insert on public.health_profiles for insert to authenticated
  with check (organization_id = (select public.app_current_org_id())
              and public.app_has_sensitive_consent(member_id));
create policy assessment_sessions_insert on public.assessment_sessions for insert to authenticated
  with check (organization_id = (select public.app_current_org_id())
              and public.app_has_sensitive_consent(member_id));

-- 기준·콘텐츠·규칙 마스터: 모두 조회, 시스템 관리자만 변경
do $$
declare t text;
begin
  foreach t in array array['assessment_types','reference_standards','exercise_library','recommendation_rules']
  loop
    execute format($f$create policy %I on public.%I for select to authenticated using (true)$f$, t || '_select', t);
    execute format($f$create policy %I on public.%I for insert to authenticated
                     with check ((select public.app_is_system_admin()))$f$, t || '_insert', t);
    execute format($f$create policy %I on public.%I for update to authenticated
                     using ((select public.app_is_system_admin())) with check ((select public.app_is_system_admin()))$f$, t || '_update', t);
  end loop;
end $$;

-- 감사로그: 기관 관리자는 자기 기관 로그 조회, 시스템 관리자는 기관 외 로그 조회. 수정·삭제 정책 없음
create policy audit_select on public.audit_logs for select to authenticated
  using ((organization_id = (select public.app_current_org_id()) and (select public.app_current_role()) = 'org_admin')
         or ((select public.app_is_system_admin()) and organization_id is null));

-- ---------------------------------------------------------------------
-- 4. 감사로그 트리거 (생성·수정·삭제)
-- ---------------------------------------------------------------------
create or replace function public.audit_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_org uuid;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org := case when tg_table_name = 'organizations' then (v_row->>'id')::uuid
                else nullif(v_row->>'organization_id','')::uuid end;
  insert into public.audit_logs (organization_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_org, auth.uid(), lower(tg_op), tg_table_name, v_row->>'id',
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['organizations','users','members','health_profiles','consents','assessment_sessions',
                           'assessment_results','exercise_plans','exercise_plan_items','programs','program_members',
                           'attendance','exercise_logs','reference_standards','exercise_library','recommendation_rules']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row_change()', t, t);
  end loop;
end $$;

-- 조회·출력·내보내기 기록 (서버 라우트에서 호출)
create or replace function public.log_access(p_action text, p_table text, p_record text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_action not in ('select','print','export','approve') then
    raise exception 'invalid audit action %', p_action;
  end if;
  insert into public.audit_logs (organization_id, actor_id, action, table_name, record_id, detail)
  values (public.app_current_org_id(), auth.uid(), p_action, p_table, p_record, p_detail);
end $$;
revoke all on function public.log_access(text, text, text, jsonb) from public, anon;
grant execute on function public.log_access(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. 기관 가입 트리거 (ORG-001): 가입 시 '승인 대기' 기관과 기관 관리자 계정 생성
--    클라이언트가 보낸 메타데이터로는 새 대기 기관만 만들 수 있다.
--    기존 기관에 소속되는 담당자 계정은 서버(서비스 키)에서만 만든다.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_org_id uuid;
  v_type text;
begin
  if v_meta->>'signup_kind' = 'organization' then
    v_type := coalesce(v_meta->>'org_type', 'other');
    if v_type not in ('senior_welfare','public_health','day_care','health_promotion','other') then
      v_type := 'other';
    end if;
    insert into public.organizations (name, org_type, address, phone, status)
    values (left(coalesce(nullif(v_meta->>'org_name',''), '이름 없음'), 200), v_type,
            left(v_meta->>'org_address', 300), left(v_meta->>'org_phone', 50), 'pending')
    returning id into v_org_id;

    insert into public.users (id, organization_id, role, name, email)
    values (new.id, v_org_id, 'org_admin', left(coalesce(nullif(v_meta->>'user_name',''), new.email), 100), new.email);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------
-- 6. Storage: 기관 로고 (비공개 버킷, 경로 첫 폴더 = 기관 ID)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('org-assets', 'org-assets', false)
on conflict (id) do nothing;

create policy org_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'org-assets' and (storage.foldername(name))[1] = (select public.app_current_org_id())::text);
create policy org_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets' and (storage.foldername(name))[1] = (select public.app_current_org_id())::text
              and (select public.app_current_role()) = 'org_admin');
create policy org_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'org-assets' and (storage.foldername(name))[1] = (select public.app_current_org_id())::text
         and (select public.app_current_role()) = 'org_admin');
