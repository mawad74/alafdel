-- NEXORA Competitor Intelligence
-- Tenant/site-scoped competitor directory and immutable evidence snapshots.
-- This migration does not alter tracking, OAuth, Google Ads campaigns, or theme settings.

create table if not exists public.nexora_competitors (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  website_url text not null check (char_length(website_url) <= 1200),
  domain text not null check (char_length(domain) between 3 and 253),
  primary_service text not null default '' check (char_length(primary_service) <= 180),
  target_locations text[] not null default '{}'::text[],
  notes text not null default '' check (char_length(notes) <= 4000),
  is_archived boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nexora_competitors_site_domain_unique unique (site_id, domain)
);

create table if not exists public.nexora_competitor_scans (
  id uuid primary key default gen_random_uuid(),
  competitor_id uuid not null references public.nexora_competitors(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scan_type text not null check (scan_type in ('website_scan','ad_observation','keyword_observation','price_observation','location_observation','budget_signal','auction_insights_import')),
  source_url text check (source_url is null or char_length(source_url) <= 1600),
  scan_result jsonb not null default '{}'::jsonb,
  confidence text not null default 'medium' check (confidence in ('high','medium','low','unknown')),
  captured_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists nexora_competitors_site_active_idx
  on public.nexora_competitors(site_id, is_archived, updated_at desc);
create index if not exists nexora_competitor_scans_site_competitor_idx
  on public.nexora_competitor_scans(site_id, competitor_id, captured_at desc);
create index if not exists nexora_competitor_scans_result_gin_idx
  on public.nexora_competitor_scans using gin (scan_result);

alter table public.nexora_competitors enable row level security;
alter table public.nexora_competitor_scans enable row level security;

-- Reads require active subscription and site access. Changes are restricted to workspace
-- owners/admins/analysts; only owners/admins may delete competitor records.
drop policy if exists nexora_competitors_read on public.nexora_competitors;
create policy nexora_competitors_read
  on public.nexora_competitors for select to authenticated
  using (public.has_active_site_analytics_access(site_id));

drop policy if exists nexora_competitors_insert on public.nexora_competitors;
create policy nexora_competitors_insert
  on public.nexora_competitors for insert to authenticated
  with check (
    public.has_active_site_analytics_access(site_id)
    and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
    and exists (select 1 from public.sites s where s.id = nexora_competitors.site_id and s.workspace_id = nexora_competitors.workspace_id)
    and created_by = auth.uid()
  );

drop policy if exists nexora_competitors_update on public.nexora_competitors;
create policy nexora_competitors_update
  on public.nexora_competitors for update to authenticated
  using (
    public.has_active_site_analytics_access(site_id)
    and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
  )
  with check (
    public.has_active_site_analytics_access(site_id)
    and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
    and exists (select 1 from public.sites s where s.id = nexora_competitors.site_id and s.workspace_id = nexora_competitors.workspace_id)
  );

drop policy if exists nexora_competitors_delete on public.nexora_competitors;
create policy nexora_competitors_delete
  on public.nexora_competitors for delete to authenticated
  using (
    public.has_active_site_analytics_access(site_id)
    and public.has_site_role(site_id, array['owner','admin']::text[])
  );

drop policy if exists nexora_competitor_scans_read on public.nexora_competitor_scans;
create policy nexora_competitor_scans_read
  on public.nexora_competitor_scans for select to authenticated
  using (public.has_active_site_analytics_access(site_id));

drop policy if exists nexora_competitor_scans_insert on public.nexora_competitor_scans;
create policy nexora_competitor_scans_insert
  on public.nexora_competitor_scans for insert to authenticated
  with check (
    public.has_active_site_analytics_access(site_id)
    and public.has_site_role(site_id, array['owner','admin','analyst']::text[])
    and exists (
      select 1 from public.nexora_competitors c
      where c.id = nexora_competitor_scans.competitor_id and c.site_id = nexora_competitor_scans.site_id and c.workspace_id = nexora_competitor_scans.workspace_id
    )
    and created_by = auth.uid()
  );

revoke all on public.nexora_competitors from anon;
revoke all on public.nexora_competitor_scans from anon;
grant select, insert, update, delete on public.nexora_competitors to authenticated;
grant select, insert on public.nexora_competitor_scans to authenticated;

grant all on public.nexora_competitors to service_role;
grant all on public.nexora_competitor_scans to service_role;

comment on table public.nexora_competitors is 'Per-site competitor registry for NEXORA competitor intelligence.';
comment on table public.nexora_competitor_scans is 'Evidence snapshots for public website audits, manual observations, and imported Auction Insights reports.';
