-- =====================================================================
-- Brain Health MVP v1.0 : 강사 직접 가입 + 여러 기관 동시 소속
--
-- - 강사(담당자)는 이메일 또는 카카오로 직접 가입한다. 가입 직후에는 소속 기관이 없다.
-- - 시스템 관리자가 memberships 에 기관·권한을 배정한다. 한 사람이 여러 기관에 소속될 수 있다.
-- - users.organization_id 는 "지금 작업 중인 기관", users.role 은 그 기관에서의 권한이다.
--   memberships 가 바뀌면 트리거가 맞춰 주고, 기관 전환은 switch_organization() 으로만 한다.
--   그래서 기존 RLS 정책(app_current_org_id 기준)은 그대로 쓴다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 소속 테이블
-- ---------------------------------------------------------------------
create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  organization_id  uuid not null references public.organizations(id),
  role             text not null default 'staff' check (role in ('org_admin','staff')),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, organization_id)
);
create index memberships_org_idx on public.memberships (organization_id);

-- 카카오 가입자는 이메일이 없을 수 있다
alter table public.users alter column email drop not null;

-- 기관 사용자도 소속 없이(배정 대기) 있을 수 있다
alter table public.users drop constraint users_org_role_chk;
alter table public.users add constraint users_org_role_chk check (
  (role = 'system_admin' and organization_id is null) or role in ('org_admin','staff')
);

-- 기존 기관 사용자를 소속으로 옮긴다
insert into public.memberships (user_id, organization_id, role)
select id, organization_id, role from public.users
where role in ('org_admin','staff') and organization_id is not null
on conflict (user_id, organization_id) do nothing;

-- ---------------------------------------------------------------------
-- 2. 권한 헬퍼 함수: 현재 기관은 활성 소속이 있어야 한다
-- ---------------------------------------------------------------------
create or replace function public.app_current_org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.organization_id
  from public.users u
  join public.memberships m on m.user_id = u.id and m.organization_id = u.organization_id and m.active
  join public.organizations o on o.id = u.organization_id
  where u.id = auth.uid() and u.active and o.status = 'approved'
    and u.role in ('org_admin','staff')
$$;

create or replace function public.app_current_role() returns text
language sql stable security definer set search_path = '' as $$
  select case when u.role = 'system_admin' then 'system_admin' else m.role end
  from public.users u
  left join public.memberships m on m.user_id = u.id and m.organization_id = u.organization_id and m.active
  where u.id = auth.uid() and u.active
$$;

-- ---------------------------------------------------------------------
-- 3. 현재 기관 맞추기 (소속 변경 트리거) · 기관 전환
-- ---------------------------------------------------------------------
create or replace function public.sync_current_org(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_role text;
begin
  select organization_id into v_org from public.users where id = p_user and role <> 'system_admin';
  if not found then return; end if;

  -- 지금 기관의 소속이 살아 있으면 권한만 맞춘다
  select m.role into v_role from public.memberships m
  where m.user_id = p_user and m.organization_id = v_org and m.active;

  -- 아니면 다른 활성 소속(승인된 기관 우선)으로 옮기고, 없으면 배정 대기
  if v_role is null then
    select m.organization_id, m.role into v_org, v_role
    from public.memberships m join public.organizations o on o.id = m.organization_id
    where m.user_id = p_user and m.active
    order by (o.status = 'approved') desc, m.created_at
    limit 1;
  end if;

  update public.users
  set organization_id = v_org, role = coalesce(v_role, 'staff')
  where id = p_user
    and (organization_id is distinct from v_org or role is distinct from coalesce(v_role, 'staff'));
end $$;
revoke all on function public.sync_current_org(uuid) from public, anon, authenticated;

create or replace function public.memberships_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.sync_current_org(coalesce(new.user_id, old.user_id));
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    perform public.sync_current_org(old.user_id);
  end if;
  return null;
end $$;

create trigger memberships_sync after insert or update or delete on public.memberships
  for each row execute function public.memberships_sync();
create trigger memberships_touch before update on public.memberships
  for each row execute function public.touch_updated_at();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function public.audit_row_change();

-- 로그인 사용자가 자기 소속 기관 중 하나로 작업 기관을 바꾼다
create or replace function public.switch_organization(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
begin
  select m.role into v_role
  from public.memberships m join public.users u on u.id = m.user_id
  where m.user_id = auth.uid() and m.organization_id = p_org and m.active and u.active;
  if v_role is null then
    raise exception '소속되지 않은 기관입니다';
  end if;
  update public.users set organization_id = p_org, role = v_role where id = auth.uid();
end $$;
revoke all on function public.switch_organization(uuid) from public, anon;
grant execute on function public.switch_organization(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
alter table public.memberships enable row level security;

-- 본인 소속, 현재 기관의 소속(같은 기관 강사 목록), 시스템 관리자
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = auth.uid()
         or organization_id = (select public.app_current_org_id())
         or (select public.app_is_system_admin()));
-- 배정·권한 변경·해제는 시스템 관리자만
create policy memberships_insert on public.memberships for insert to authenticated
  with check ((select public.app_is_system_admin()));
create policy memberships_update on public.memberships for update to authenticated
  using ((select public.app_is_system_admin())) with check ((select public.app_is_system_admin()));
create policy memberships_delete on public.memberships for delete to authenticated
  using ((select public.app_is_system_admin()));

-- 사용자: 본인, 현재 기관에 소속된 사람, 시스템 관리자
drop policy users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (id = auth.uid()
         or exists (select 1 from public.memberships m
                    where m.user_id = users.id and m.organization_id = (select public.app_current_org_id()))
         or (select public.app_is_system_admin()));
-- 계정 정보(활성 여부 등)는 시스템 관리자만 바꾼다. 소속·권한은 memberships 로 관리한다.
drop policy users_update on public.users;
create policy users_update on public.users for update to authenticated
  using ((select public.app_is_system_admin())) with check ((select public.app_is_system_admin()));

-- 기관: 소속된 모든 기관의 이름·상태를 볼 수 있어야 기관 전환이 가능하다
drop policy org_select on public.organizations;
create policy org_select on public.organizations for select to authenticated
  using (id = (select public.app_user_org_id())
         or exists (select 1 from public.memberships m
                    where m.user_id = auth.uid() and m.organization_id = organizations.id and m.active)
         or (select public.app_is_system_admin()));

-- ---------------------------------------------------------------------
-- 5. 가입 트리거
--    - signup_kind = 'organization': 승인 대기 기관 + 기관 관리자 (기존과 같음, 소속 추가)
--    - signup_kind = 'instructor' 또는 카카오 가입: 소속 없는 강사 계정 (시스템 관리자가 배정)
--    - 그 밖(대시보드에서 만든 계정 등)은 users 행을 만들지 않는다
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
    insert into public.memberships (user_id, organization_id, role) values (new.id, v_org_id, 'org_admin');

  elsif v_meta->>'signup_kind' = 'instructor'
        or coalesce(new.raw_app_meta_data->>'provider', '') = 'kakao' then
    insert into public.users (id, organization_id, role, name, email)
    values (new.id, null, 'staff',
            left(coalesce(nullif(v_meta->>'user_name',''), nullif(v_meta->>'full_name',''), nullif(v_meta->>'name',''),
                          nullif(v_meta->>'nickname',''), nullif(v_meta->>'preferred_username',''), new.email, '카카오 사용자'), 100),
            new.email)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 6. 권한 (20261205000004_grants.sql 의 기본 권한이 새 테이블에도 적용되지만 명시해 둔다)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.memberships to authenticated;
grant all on public.memberships to service_role;
