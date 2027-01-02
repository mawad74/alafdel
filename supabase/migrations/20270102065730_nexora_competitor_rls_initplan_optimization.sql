-- Recorded live as 20270102065730_nexora_competitor_rls_initplan_optimization.
-- Wrap auth.uid() in SELECT to avoid per-row initplan evaluation.

drop policy if exists nexora_competitors_insert on public.nexora_competitors;
create policy nexora_competitors_insert
on public.nexora_competitors for insert to authenticated
with check (
  public.has_active_site_analytics_access(site_id)
  and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
  and exists (
    select 1 from public.sites s
    where s.id = nexora_competitors.site_id
      and s.workspace_id = nexora_competitors.workspace_id
  )
  and created_by = (select auth.uid())
);

drop policy if exists nexora_competitor_scans_insert on public.nexora_competitor_scans;
create policy nexora_competitor_scans_insert
on public.nexora_competitor_scans for insert to authenticated
with check (
  public.has_active_site_analytics_access(site_id)
  and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
  and exists (
    select 1 from public.nexora_competitors c
    where c.id = nexora_competitor_scans.competitor_id
      and c.site_id = nexora_competitor_scans.site_id
      and c.workspace_id = nexora_competitor_scans.workspace_id
  )
  and created_by = (select auth.uid())
);
