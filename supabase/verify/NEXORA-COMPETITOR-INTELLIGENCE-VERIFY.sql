-- NEXORA Competitor Intelligence: read-only verification only.
-- Safe to run in Supabase SQL Editor. No rows are created or modified.

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  (select count(*) from pg_policies p
   where p.schemaname = 'public' and p.tablename = c.relname) as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('nexora_competitors', 'nexora_competitor_scans')
order by c.relname;

select proname, pg_get_function_identity_arguments(oid) as arguments
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('has_active_site_analytics_access', 'has_site_role')
order by proname;

select policyname, tablename, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('nexora_competitors', 'nexora_competitor_scans')
order by tablename, cmd, policyname;


-- Authenticated clients may read through RLS but cannot bypass the Edge Function
-- for writes. The function validates session, active site access and role first.
select
  has_table_privilege('authenticated', 'public.nexora_competitors', 'SELECT') as authenticated_can_read_competitors,
  has_table_privilege('authenticated', 'public.nexora_competitors', 'INSERT') as authenticated_can_insert_competitors,
  has_table_privilege('authenticated', 'public.nexora_competitors', 'UPDATE') as authenticated_can_update_competitors,
  has_table_privilege('authenticated', 'public.nexora_competitor_scans', 'SELECT') as authenticated_can_read_scans,
  has_table_privilege('authenticated', 'public.nexora_competitor_scans', 'INSERT') as authenticated_can_insert_scans,
  has_table_privilege('authenticated', 'public.nexora_competitor_scans', 'DELETE') as authenticated_can_delete_scans;
