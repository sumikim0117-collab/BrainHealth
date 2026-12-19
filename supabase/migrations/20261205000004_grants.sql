-- =====================================================================
-- Brain Health MVP v1.0 : 테이블 권한 (GRANT)
-- 최근 Supabase 프로젝트는 public 스키마의 새 테이블에 API 역할 권한을 자동으로 주지 않는다.
-- 권한이 없으면 RLS 이전 단계에서 "permission denied for table ..." 로 막힌다.
--
-- - authenticated: 로그인 사용자. 실제 접근 범위는 RLS 정책(20261205000002_security.sql)이 제한한다.
-- - service_role : 서버 전용 관리자 키 (RLS 우회). 담당자 계정 생성·데모 데이터에 사용.
-- - anon         : 권한 없음. 모든 정책이 authenticated 대상이고, 가입은 Auth + security definer 트리거로 처리된다.
-- 모든 public 테이블에 RLS가 켜져 있어야 한다 (security.sql 에서 20개 모두 enable).
-- =====================================================================

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- RLS 정책에서 호출하는 권한 헬퍼 함수 (security definer)
grant execute on function public.app_current_org_id() to authenticated, service_role;
grant execute on function public.app_current_role() to authenticated, service_role;
grant execute on function public.app_is_system_admin() to authenticated, service_role;
grant execute on function public.app_user_org_id() to authenticated, service_role;
grant execute on function public.app_has_sensitive_consent(uuid) to authenticated, service_role;
grant execute on function public.log_access(text, text, text, jsonb) to service_role;

-- 이후 마이그레이션으로 만드는 테이블·시퀀스에도 같은 권한을 준다
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
