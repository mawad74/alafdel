-- Recorded live as 20270102070250_nexora_competitor_api_mutation_guard.
-- Competitor mutations are routed through the JWT-validated Edge Function,
-- which checks site subscription and role before using the service role.
-- Authenticated clients retain SELECT access but cannot bypass API validation.
revoke insert, update, delete on public.nexora_competitors from authenticated;
revoke insert, update, delete on public.nexora_competitor_scans from authenticated;
grant select on public.nexora_competitors to authenticated;
grant select on public.nexora_competitor_scans to authenticated;
