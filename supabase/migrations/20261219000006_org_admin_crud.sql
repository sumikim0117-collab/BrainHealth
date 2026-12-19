-- =====================================================================
-- Brain Health MVP v1.0 : 시스템 관리자의 기관 추가·수정·삭제
--
-- - 추가: 시스템 관리자가 직접 기관을 등록한다 (강사 배정용). RLS insert 정책.
-- - 수정: 기존 org_update 정책이 시스템 관리자를 이미 허용한다.
-- - 삭제: delete_organization() 함수로만 한다.
--   소속(memberships)은 함께 지우고(강사는 다른 소속 기관이나 배정 대기로 옮겨진다),
--   회원·평가 등 기관 데이터가 하나라도 있으면 삭제하지 않는다 (이용 중지로 처리).
-- =====================================================================

create policy org_insert on public.organizations for insert to authenticated
  with check ((select public.app_is_system_admin()));

create or replace function public.delete_organization(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.app_is_system_admin() then
    raise exception '시스템 관리자만 기관을 삭제할 수 있습니다';
  end if;
  if not exists (select 1 from public.organizations where id = p_org) then
    raise exception '기관을 찾을 수 없습니다';
  end if;

  -- 소속 해제 (memberships_sync 트리거가 강사의 작업 기관을 옮긴다)
  delete from public.memberships where organization_id = p_org;
  -- 소속 없이 이 기관을 가리키던 계정 정리
  update public.users set organization_id = null where organization_id = p_org and role <> 'system_admin';

  begin
    delete from public.organizations where id = p_org;
  exception when foreign_key_violation then
    raise exception '회원·평가·프로그램 등 데이터가 있는 기관은 삭제할 수 없습니다. 이용 중지로 바꾸세요.';
  end;
end $$;
revoke all on function public.delete_organization(uuid) from public, anon;
grant execute on function public.delete_organization(uuid) to authenticated;
