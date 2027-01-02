


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."admin_approve_subscription_request"("p_request_id" "uuid", "p_duration_days" integer DEFAULT 30, "p_payment_reference" "text" DEFAULT NULL::"text", "p_admin_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_request public.subscription_requests%rowtype;
  v_subscription public.subscriptions%rowtype;
  v_previous public.subscriptions%rowtype;
  v_subscription_id uuid;
  v_plan_price numeric(12,2);
  v_currency text;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  if p_duration_days is null or p_duration_days < 1 or p_duration_days > 3650 then raise exception 'Invalid subscription duration'; end if;
  select * into v_request from public.subscription_requests where id = p_request_id for update;
  if not found or v_request.status <> 'pending' then raise exception 'Pending request not found'; end if;

  for v_previous in
    update public.subscriptions set status = 'expired', updated_at = now()
    where workspace_id = v_request.workspace_id and status = 'active'
    returning *
  loop
    insert into public.subscription_admin_audit(subscription_id, workspace_id, action, old_values, new_values, changed_by)
    values (
      v_previous.id, v_previous.workspace_id, 'expired',
      jsonb_build_object('plan_id',v_previous.plan_id,'status','active','starts_at',v_previous.starts_at,'ends_at',v_previous.ends_at),
      jsonb_build_object('plan_id',v_previous.plan_id,'status','expired','starts_at',v_previous.starts_at,'ends_at',v_previous.ends_at),
      (select auth.uid())
    );
  end loop;

  insert into public.subscriptions(workspace_id, plan_id, status, starts_at, ends_at, activated_by, admin_notes)
  values (v_request.workspace_id, v_request.plan_id, 'active', now(), now() + make_interval(days => p_duration_days), (select auth.uid()), nullif(left(coalesce(p_admin_note,''),1000),''))
  returning * into v_subscription;
  v_subscription_id := v_subscription.id;

  insert into public.subscription_admin_audit(subscription_id, workspace_id, action, old_values, new_values, changed_by)
  values (
    v_subscription.id, v_subscription.workspace_id, 'created', '{}'::jsonb,
    jsonb_build_object('plan_id',v_subscription.plan_id,'status',v_subscription.status,'starts_at',v_subscription.starts_at,'ends_at',v_subscription.ends_at),
    (select auth.uid())
  );

  update public.subscription_requests
  set status = 'approved', payment_reference = nullif(left(coalesce(p_payment_reference,''),160),''),
      admin_note = nullif(left(coalesce(p_admin_note,''),1000),''), handled_by = (select auth.uid()), handled_at = now(), updated_at = now()
  where id = p_request_id;
  select price_monthly, currency into v_plan_price, v_currency from public.plans where id = v_request.plan_id;
  insert into public.subscription_payments(subscription_id, request_id, workspace_id, amount, currency, method, reference, status, confirmed_by, confirmed_at, notes)
  values (v_subscription_id, p_request_id, v_request.workspace_id, v_plan_price, coalesce(v_currency,'SAR'), 'manual_whatsapp', nullif(left(coalesce(p_payment_reference,''),160),''), 'confirmed', (select auth.uid()), now(), 'Manually confirmed by platform administrator.');
  return v_subscription_id;
end;
$$;


ALTER FUNCTION "public"."admin_approve_subscription_request"("p_request_id" "uuid", "p_duration_days" integer, "p_payment_reference" "text", "p_admin_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_archive_subscription_audit"("p_audit_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_archive_all" boolean DEFAULT false) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer := 0;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  if coalesce(p_archive_all, false) then
    update public.subscription_admin_audit
    set archived_at = now(), archived_by = (select auth.uid())
    where archived_at is null;
    get diagnostics v_count = row_count;
    return v_count;
  end if;
  if p_audit_ids is null or cardinality(p_audit_ids) = 0 then raise exception 'Select at least one audit record'; end if;
  update public.subscription_admin_audit
  set archived_at = now(), archived_by = (select auth.uid())
  where id = any(p_audit_ids) and archived_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


ALTER FUNCTION "public"."admin_archive_subscription_audit"("p_audit_ids" "uuid"[], "p_archive_all" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reject_subscription_request"("p_request_id" "uuid", "p_admin_note" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  update public.subscription_requests
  set status = 'rejected', admin_note = nullif(left(coalesce(p_admin_note,''),1000),''),
      handled_by = (select auth.uid()), handled_at = now(), updated_at = now()
  where id = p_request_id and status = 'pending';
  return found;
end;
$$;


ALTER FUNCTION "public"."admin_reject_subscription_request"("p_request_id" "uuid", "p_admin_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_restore_subscription_audit"("p_audit_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  if p_audit_id is null then raise exception 'Audit record id is required'; end if;
  update public.subscription_admin_audit
  set archived_at = null, archived_by = null
  where id = p_audit_id and archived_at is not null;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;


ALTER FUNCTION "public"."admin_restore_subscription_audit"("p_audit_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_review_google_ads_account_change"("p_request_id" "uuid", "p_approve" boolean, "p_admin_note" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_request public.google_ads_account_change_requests%rowtype;
  v_customer_row_id uuid;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform administrator permission required';
  END IF;
  SELECT * INTO v_request
  FROM public.google_ads_account_change_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'Pending Google Ads account change request not found';
  END IF;

  IF coalesce(p_approve, false) THEN
    SELECT gc.id INTO v_customer_row_id
    FROM public.google_ads_customers gc
    JOIN public.google_ads_oauth_connections c ON c.id = gc.connection_id
    WHERE gc.customer_id = v_request.requested_customer_id
      AND c.workspace_id = v_request.workspace_id
      AND c.connection_status = 'connected'
      AND c.refresh_token_secret_id IS NOT NULL
    ORDER BY gc.last_synced_at DESC NULLS LAST, gc.created_at DESC
    LIMIT 1;
    IF v_customer_row_id IS NULL THEN
      RAISE EXCEPTION 'The requested Google Ads account is no longer connected; ask the customer to reconnect and submit a new request';
    END IF;

    UPDATE public.site_google_ads_accounts
    SET is_primary = false
    WHERE site_id = v_request.site_id AND is_primary = true;
    INSERT INTO public.site_google_ads_accounts(site_id, google_ads_customer_id, is_primary)
    VALUES (v_request.site_id, v_customer_row_id, true)
    ON CONFLICT (site_id, google_ads_customer_id)
    DO UPDATE SET is_primary = true;
  END IF;

  UPDATE public.google_ads_account_change_requests
  SET status = CASE WHEN coalesce(p_approve, false) THEN 'approved' ELSE 'rejected' END,
      admin_note = nullif(left(coalesce(p_admin_note, ''), 1000), ''),
      handled_by = (SELECT auth.uid()), handled_at = now(), updated_at = now()
  WHERE id = p_request_id;
  RETURN true;
END;
$$;


ALTER FUNCTION "public"."admin_review_google_ads_account_change"("p_request_id" "uuid", "p_approve" boolean, "p_admin_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_platform_setting"("p_setting_key" "text", "p_setting_value" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_phone text;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform administrator permission required';
  END IF;

  IF p_setting_key IS DISTINCT FROM 'support_whatsapp' THEN
    RAISE EXCEPTION 'Setting is not permitted';
  END IF;

  v_phone := pg_catalog.regexp_replace(COALESCE(p_setting_value, ''), '[^0-9]', '', 'g');
  IF v_phone <> '' AND (pg_catalog.length(v_phone) < 8 OR pg_catalog.length(v_phone) > 15) THEN
    RAISE EXCEPTION 'Invalid WhatsApp phone number';
  END IF;

  INSERT INTO public.platform_settings(setting_key, setting_value, updated_by, updated_at)
  VALUES ('support_whatsapp', NULLIF(v_phone, ''), (SELECT auth.uid()), pg_catalog.now())
  ON CONFLICT (setting_key) DO UPDATE
    SET setting_value = EXCLUDED.setting_value,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at;

  RETURN true;
END;
$$;


ALTER FUNCTION "public"."admin_set_platform_setting"("p_setting_key" "text", "p_setting_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_workspace_status"("p_workspace_id" "uuid", "p_status" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  if p_workspace_id is null or p_status is null or p_status not in ('active','suspended','closed') then raise exception 'Invalid workspace or status'; end if;
  if p_status = 'closed' then
    if exists (
      select 1 from public.subscriptions sub
      where sub.workspace_id = p_workspace_id and sub.status = 'active'
        and (sub.starts_at is null or sub.starts_at <= now())
        and (sub.ends_at is null or sub.ends_at > now())
    ) then raise exception 'Cannot archive a workspace with an active subscription; suspend or expire the subscription first'; end if;
    if exists (select 1 from public.subscription_requests r where r.workspace_id = p_workspace_id and r.status = 'pending') then
      raise exception 'Cannot archive a workspace with a pending subscription request';
    end if;
  end if;
  update public.workspaces set status = p_status, updated_at = now() where id = p_workspace_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Workspace not found'; end if;
  return true;
end;
$$;


ALTER FUNCTION "public"."admin_set_workspace_status"("p_workspace_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_workspaces_status"("p_workspace_ids" "uuid"[], "p_status" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator permission required'; end if;
  if p_workspace_ids is null or cardinality(p_workspace_ids) = 0 or p_status is null or p_status not in ('active','suspended','closed') then
    raise exception 'Select workspaces and provide a valid status';
  end if;
  if p_status = 'closed' then
    if exists (
      select 1 from public.subscriptions sub
      where sub.workspace_id = any(p_workspace_ids) and sub.status = 'active'
        and (sub.starts_at is null or sub.starts_at <= now())
        and (sub.ends_at is null or sub.ends_at > now())
    ) then raise exception 'One or more workspaces have an active subscription; close was cancelled'; end if;
    if exists (select 1 from public.subscription_requests r where r.workspace_id = any(p_workspace_ids) and r.status = 'pending') then
      raise exception 'One or more workspaces have pending subscription requests; close was cancelled';
    end if;
  end if;
  update public.workspaces set status = p_status, updated_at = now() where id = any(p_workspace_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


ALTER FUNCTION "public"."admin_set_workspaces_status"("p_workspace_ids" "uuid"[], "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_subscription"("p_subscription_id" "uuid", "p_plan_id" "uuid", "p_status" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_limits_override" "jsonb", "p_features_override" "jsonb", "p_admin_notes" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_old public.subscriptions%rowtype;
  v_new public.subscriptions%rowtype;
  v_limits jsonb := coalesce(p_limits_override, '{}'::jsonb);
  v_features jsonb := coalesce(p_features_override, '{}'::jsonb);
  v_action text;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator permission required';
  end if;
  if p_subscription_id is null or p_plan_id is null then
    raise exception 'Subscription and plan are required';
  end if;
  if p_status is null or p_status not in ('pending','active','past_due','cancelled','expired') then
    raise exception 'Invalid subscription status';
  end if;
  if p_starts_at is null or (p_ends_at is not null and p_ends_at <= p_starts_at) then
    raise exception 'Invalid subscription dates';
  end if;
  if jsonb_typeof(v_limits) <> 'object' or jsonb_typeof(v_features) <> 'object' then
    raise exception 'Subscription overrides must be JSON objects';
  end if;
  if not exists (select 1 from public.plans p where p.id = p_plan_id) then
    raise exception 'Selected plan was not found';
  end if;
  if (v_limits ? 'max_sites' and coalesce((v_limits ->> 'max_sites')::numeric, 0) < 1)
     or (v_limits ? 'max_members' and coalesce((v_limits ->> 'max_members')::numeric, 0) < 1)
     or (v_limits ? 'max_monthly_events' and coalesce((v_limits ->> 'max_monthly_events')::numeric, -1) < 0) then
    raise exception 'Invalid subscription limit override';
  end if;
  if exists (
    select 1 from jsonb_each(v_features) item
    where jsonb_typeof(item.value) <> 'boolean'
  ) then
    raise exception 'Feature overrides must contain boolean values only';
  end if;

  select * into v_old
  from public.subscriptions
  where id = p_subscription_id
  for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if p_status = 'active' and exists (
    select 1 from public.subscriptions other
    where other.workspace_id = v_old.workspace_id
      and other.status = 'active'
      and other.id <> p_subscription_id
  ) then
    raise exception 'Workspace already has another active subscription';
  end if;

  update public.subscriptions
  set plan_id = p_plan_id,
      status = p_status,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      limits_override = v_limits,
      features_override = v_features,
      admin_notes = nullif(left(btrim(coalesce(p_admin_notes, '')), 2000), ''),
      updated_at = now()
  where id = p_subscription_id
  returning * into v_new;

  v_action := case when v_old.plan_id is distinct from v_new.plan_id then 'plan_changed' else 'updated' end;
  insert into public.subscription_admin_audit(
    subscription_id, workspace_id, action, old_values, new_values, changed_by
  ) values (
    v_new.id,
    v_new.workspace_id,
    v_action,
    jsonb_build_object(
      'plan_id', v_old.plan_id,
      'status', v_old.status,
      'starts_at', v_old.starts_at,
      'ends_at', v_old.ends_at,
      'limits_override', v_old.limits_override,
      'features_override', v_old.features_override,
      'admin_notes', v_old.admin_notes
    ),
    jsonb_build_object(
      'plan_id', v_new.plan_id,
      'status', v_new.status,
      'starts_at', v_new.starts_at,
      'ends_at', v_new.ends_at,
      'limits_override', v_new.limits_override,
      'features_override', v_new.features_override,
      'admin_notes', v_new.admin_notes
    ),
    (select auth.uid())
  );
  return true;
end;
$$;


ALTER FUNCTION "public"."admin_update_subscription"("p_subscription_id" "uuid", "p_plan_id" "uuid", "p_status" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_limits_override" "jsonb", "p_features_override" "jsonb", "p_admin_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_site_dashboard"("p_site_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.has_active_site_analytics_access(p_site_id);
$$;


ALTER FUNCTION "public"."can_access_site_dashboard"("p_site_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_presence_quota"("p_ip" "inet", "p_limit" integer DEFAULT 10) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_hits integer;
begin
  if p_ip is null or p_limit < 1 then return false; end if;
  insert into private.presence_rate_limits (ip_address, window_start, hits)
  values (p_ip, date_trunc('minute', now()), 1)
  on conflict (ip_address, window_start)
  do update set hits = private.presence_rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;


ALTER FUNCTION "public"."consume_presence_quota"("p_ip" "inet", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_site_monthly_events"("p_site_id" "uuid", "p_amount" integer DEFAULT 1) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_limit bigint;
  v_month date := (date_trunc('month', now() at time zone 'UTC'))::date;
  v_new_count bigint;
begin
  if p_amount is null or p_amount < 1 or p_amount > 1000 then return false; end if;
  select coalesce(nullif(sub.limits_override->>'max_monthly_events','')::bigint, p.max_monthly_events)
  into v_limit
  from public.sites s
  join public.workspaces w on w.id = s.workspace_id
  join lateral (
    select x.plan_id, x.limits_override, x.features_override
    from public.subscriptions x
    where x.workspace_id = s.workspace_id and x.status = 'active'
      and x.starts_at <= now() and (x.ends_at is null or x.ends_at > now())
    order by x.starts_at desc limit 1
  ) sub on true
  join public.plans p on p.id = sub.plan_id
  where s.id = p_site_id and s.is_active = true and s.tracking_status = 'active'
    and s.domain_verified_at is not null and w.status = 'active';
  if not found then return false; end if;

  insert into public.site_usage_monthly(site_id, month_start, event_count, updated_at)
  values (p_site_id, v_month, p_amount, now())
  on conflict (site_id, month_start) do update
    set event_count = public.site_usage_monthly.event_count + excluded.event_count,
        updated_at = now()
    where v_limit is null or public.site_usage_monthly.event_count + excluded.event_count <= v_limit
  returning event_count into v_new_count;
  return found;
end;
$$;


ALTER FUNCTION "public"."consume_site_monthly_events"("p_site_id" "uuid", "p_amount" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_tracking_quota"("p_ip" "inet", "p_limit" integer DEFAULT 60) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_hits integer;
begin
  if p_ip is null or p_limit < 1 then
    return false;
  end if;

  insert into private.tracking_rate_limits
    (ip_address, window_start, hits)
  values
    (p_ip, date_trunc('minute', now()), 1)
  on conflict (ip_address, window_start)
  do update
    set hits = private.tracking_rate_limits.hits + 1
  returning hits into v_hits;

  return v_hits <= p_limit;
end;
$$;


ALTER FUNCTION "public"."consume_tracking_quota"("p_ip" "inet", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_workspace_site"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text", "p_site_key_hash" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_domain text;
  v_plan_max_sites integer;
  v_current_sites integer;
  v_site_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not public.is_workspace_member(p_workspace_id, array['owner','admin']) then raise exception 'Workspace permission denied'; end if;
  v_domain := lower(regexp_replace(btrim(coalesce(p_domain,'')), '^https?://', '', 'i'));
  v_domain := regexp_replace(v_domain, '/.*$', '');
  if length(v_domain) < 4 or length(v_domain) > 253 or v_domain !~ '^[a-z0-9.-]+$' or v_domain like '.%' or v_domain like '%.' or v_domain like '%..%' then
    raise exception 'Invalid website domain';
  end if;
  if coalesce(p_name,'') = '' or length(btrim(p_name)) > 120 then raise exception 'Invalid site name'; end if;
  if p_site_key_hash is null or p_site_key_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid tracking key hash'; end if;
  select p.max_sites into v_plan_max_sites
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.workspace_id = p_workspace_id and s.status = 'active'
    and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
    and (select w.status from public.workspaces w where w.id = p_workspace_id) = 'active'
  order by s.starts_at desc limit 1;
  if v_plan_max_sites is null then raise exception 'An active subscription is required before adding a website'; end if;
  select count(*) into v_current_sites from public.sites where workspace_id = p_workspace_id and is_active = true;
  if v_current_sites >= v_plan_max_sites then raise exception 'Your plan website limit has been reached'; end if;
  if exists (select 1 from public.sites where lower(domain) = v_domain) then raise exception 'This domain is already registered'; end if;
  insert into public.sites(name, base_url, domain, workspace_id, site_key_hash, is_active, tracking_status)
  values (left(btrim(p_name),120), 'https://' || v_domain, v_domain, p_workspace_id, lower(p_site_key_hash), true, 'pending')
  returning id into v_site_id;
  return v_site_id;
end;
$_$;


ALTER FUNCTION "public"."create_workspace_site"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text", "p_site_key_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_workspace_site_secure"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_domain text;
  v_site_key text;
  v_site_key_hash text;
  v_site_id uuid;
  v_max_sites integer;
  v_current_sites integer;
  v_replay_enabled boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_workspace_member(p_workspace_id, array['owner','admin']) then
    raise exception 'Workspace permission denied';
  end if;
  if v_name is null or length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Invalid site name';
  end if;

  v_domain := lower(btrim(coalesce(p_domain, '')));
  v_domain := regexp_replace(v_domain, '^https?://', '', 'i');
  v_domain := regexp_replace(v_domain, '/.*$', '');
  v_domain := regexp_replace(v_domain, ':443$', '');
  if length(v_domain) < 4 or length(v_domain) > 253
     or v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' then
    raise exception 'Invalid website domain';
  end if;
  if exists (select 1 from public.sites s where lower(s.domain) = v_domain) then
    raise exception 'This domain is already registered';
  end if;

  select
    coalesce(nullif(sub.limits_override ->> 'max_sites', '')::integer, plan.max_sites),
    coalesce(nullif(sub.features_override ->> 'replay_enabled', '')::boolean, plan.replay_enabled)
  into v_max_sites, v_replay_enabled
  from public.subscriptions sub
  join public.plans plan on plan.id = sub.plan_id
  join public.workspaces w on w.id = sub.workspace_id
  where sub.workspace_id = p_workspace_id
    and sub.status = 'active'
    and (sub.starts_at is null or sub.starts_at <= now())
    and (sub.ends_at is null or sub.ends_at > now())
    and w.status = 'active'
  order by sub.starts_at desc nulls last, sub.created_at desc
  limit 1;

  if v_max_sites is null then
    raise exception 'An active subscription is required before adding a website';
  end if;
  select count(*)::integer into v_current_sites
  from public.sites s
  where s.workspace_id = p_workspace_id and s.is_active = true;
  if v_current_sites >= v_max_sites then
    raise exception 'Your plan website limit has been reached';
  end if;

  v_site_key := 'nx_' || encode(extensions.gen_random_bytes(32), 'hex');
  v_site_key_hash := encode(extensions.digest(convert_to(v_site_key, 'UTF8'), 'sha256'), 'hex');

  insert into public.sites(
    name, base_url, domain, workspace_id, site_key_hash, is_active,
    tracking_status, tracking_key_issued, session_replay_enabled
  ) values (
    v_name, 'https://' || v_domain, v_domain, p_workspace_id, v_site_key_hash, true,
    'pending', true, coalesce(v_replay_enabled, true)
  )
  returning id into v_site_id;

  return jsonb_build_object(
    'site_id', v_site_id,
    'site_name', v_name,
    'domain', v_domain,
    'site_key', v_site_key
  );
end;
$_$;


ALTER FUNCTION "public"."create_workspace_site_secure"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ensure_site_landing_tracking_key"("p_site_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare v_workspace_id uuid; v_key text; v_hash text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select s.workspace_id into v_workspace_id from public.sites s join public.workspaces w on w.id=s.workspace_id
  where s.id=p_site_id and s.is_active=true and w.status='active';
  if v_workspace_id is null then raise exception 'Site not found or inactive'; end if;
  if not public.is_workspace_member(v_workspace_id,array['owner','admin']) then raise exception 'Workspace permission denied'; end if;
  insert into public.site_landing_settings(site_id,connector_type,updated_by) values(p_site_id,'manual',auth.uid()) on conflict(site_id) do nothing;
  select landing_tracking_key into v_key from public.site_landing_settings where site_id=p_site_id for update;
  if v_key is null then
    v_key := 'nx_' || encode(extensions.gen_random_bytes(32),'hex');
    v_hash := encode(extensions.digest(convert_to(v_key,'UTF8'),'sha256'),'hex');
    update public.site_landing_settings set landing_tracking_key=v_key,landing_tracking_key_hash=v_hash,updated_at=now(),updated_by=auth.uid() where site_id=p_site_id;
  end if;
  return jsonb_build_object('ready',true);
end;
$$;


ALTER FUNCTION "public"."ensure_site_landing_tracking_key"("p_site_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_google_ads_refresh_token"("p_secret_id" "uuid") RETURNS "text"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    select decrypted_secret
    from vault.decrypted_secrets
    where id = p_secret_id
    limit 1;
$$;


ALTER FUNCTION "public"."get_google_ads_refresh_token"("p_secret_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_workspaces"() RETURNS TABLE("workspace_id" "uuid", "workspace_name" "text", "workspace_slug" "text", "member_role" "text", "workspace_status" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select w.id, w.name, w.slug, m.role, w.status
  from public.workspaces w
  join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = (select auth.uid())
    and w.status <> 'closed'
  order by w.created_at asc;
$$;


ALTER FUNCTION "public"."get_my_workspaces"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_platform_support_whatsapp"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT ps.setting_value
  FROM public.platform_settings AS ps
  WHERE ps.setting_key = 'support_whatsapp'
  LIMIT 1;
$$;


ALTER FUNCTION "public"."get_platform_support_whatsapp"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_tracking_site_by_key"("p_site_key_hash" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'site_id',s.id,'domain',s.domain,'workspace_id',s.workspace_id,'tracking_status',s.tracking_status,
    'domain_verified_at',s.domain_verified_at,
    'replay_enabled',s.session_replay_enabled and coalesce((sub.features_override->>'replay_enabled')::boolean,p.replay_enabled),
    'google_ads_enabled',coalesce((sub.features_override->>'google_ads_enabled')::boolean,p.google_ads_enabled),
    'ai_enabled',coalesce((sub.features_override->>'ai_enabled')::boolean,p.ai_enabled),
    'max_monthly_events',coalesce(nullif(sub.limits_override->>'max_monthly_events','')::bigint,p.max_monthly_events)
  )
  from public.sites s
  join public.workspaces w on w.id=s.workspace_id
  join lateral (select x.plan_id,x.limits_override,x.features_override from public.subscriptions x
    where x.workspace_id=s.workspace_id and x.status='active' and x.starts_at<=now() and (x.ends_at is null or x.ends_at>now())
    order by x.starts_at desc limit 1) sub on true
  join public.plans p on p.id=sub.plan_id
  where (s.site_key_hash=p_site_key_hash or exists (
    select 1 from public.site_landing_settings ls where ls.site_id=s.id and ls.landing_tracking_key_hash=p_site_key_hash
  )) and s.is_active=true and s.tracking_status in ('pending','active') and w.status='active'
  limit 1;
$$;


ALTER FUNCTION "public"."get_tracking_site_by_key"("p_site_key_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_visitor_click_counts"() RETURNS TABLE("visitor_id" "text", "phone_click_count" bigint, "whatsapp_click_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    e.visitor_id,
    COUNT(*) FILTER (WHERE e.event_name = 'phone_click')::bigint,
    COUNT(*) FILTER (WHERE e.event_name = 'whatsapp_click')::bigint
  FROM public.visit_events AS e
  WHERE EXISTS (
    SELECT 1
    FROM private.analytics_admins AS a
    WHERE a.user_id = (SELECT auth.uid())
  )
  GROUP BY e.visitor_id
  HAVING COUNT(*) FILTER (WHERE e.event_name = 'phone_click') > 0
      OR COUNT(*) FILTER (WHERE e.event_name = 'whatsapp_click') > 0;
$$;


ALTER FUNCTION "public"."get_visitor_click_counts"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."google_ads_vault_read_secret"("p_secret_id" "uuid") RETURNS "text"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select decrypted_secret
  from vault.decrypted_secrets
  where id = p_secret_id
  limit 1;
$$;


ALTER FUNCTION "public"."google_ads_vault_read_secret"("p_secret_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."google_ads_vault_store_secret"("p_secret" "text", "p_name" "text", "p_description" "text" DEFAULT ''::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_secret_id uuid;
begin
  if p_secret is null or length(trim(p_secret)) = 0 then
    raise exception 'Secret value is required';
  end if;

  select vault.create_secret(p_secret, p_name, p_description, null)
    into v_secret_id;

  return v_secret_id;
end;
$$;


ALTER FUNCTION "public"."google_ads_vault_store_secret"("p_secret" "text", "p_name" "text", "p_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_nexora_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_name text;
  v_slug text;
  v_workspace_id uuid;
BEGIN
  v_name := coalesce(
    nullif(btrim(NEW.raw_user_meta_data ->> 'workspace_name'), ''),
    nullif(split_part(coalesce(NEW.email, ''), '@', 1), ''),
    'مساحة عملي'
  );
  v_name := left(v_name, 120);
  IF length(btrim(v_name)) < 2 THEN v_name := 'مساحة ' || v_name; END IF;
  v_slug := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := trim(both '-' from v_slug);
  IF length(v_slug) < 2 THEN v_slug := 'workspace'; END IF;
  v_slug := left(v_slug, 45) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);

  INSERT INTO public.workspaces(name, slug, owner_user_id)
  VALUES (v_name, v_slug, NEW.id)
  RETURNING id INTO v_workspace_id;

  INSERT INTO public.workspace_members(workspace_id, user_id, role)
  VALUES (v_workspace_id, NEW.id, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_nexora_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_active_site_analytics_access"("p_site_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.sites s
    join public.workspaces w on w.id = s.workspace_id
    join public.subscriptions sub on sub.workspace_id = w.id
    where s.id = p_site_id
      and s.is_active = true
      and w.status = 'active'
      and sub.status = 'active'
      and (sub.starts_at is null or sub.starts_at <= now())
      and (sub.ends_at is null or sub.ends_at > now())
      and public.is_workspace_member(w.id, null::text[])
  );
$$;


ALTER FUNCTION "public"."has_active_site_analytics_access"("p_site_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_site_access"("p_site_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.is_platform_admin() or exists (
    select 1 from public.sites s
    join public.workspace_members m on m.workspace_id = s.workspace_id
    join public.workspaces w on w.id = s.workspace_id
    where s.id = p_site_id
      and m.user_id = (select auth.uid())
      and w.status = 'active'
  );
$$;


ALTER FUNCTION "public"."has_site_access"("p_site_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_site_role"("p_site_id" "uuid", "p_roles" "text"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select public.is_platform_admin() or exists (
    select 1 from public.sites s
    join public.workspace_members m on m.workspace_id = s.workspace_id
    join public.workspaces w on w.id = s.workspace_id
    where s.id = p_site_id and m.user_id = (select auth.uid())
      and w.status = 'active' and m.role = any(p_roles)
  );
$$;


ALTER FUNCTION "public"."has_site_role"("p_site_id" "uuid", "p_roles" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_platform_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from private.analytics_admins a
    where a.user_id = (select auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_platform_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_visitor_dashboard_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from private.analytics_admins a
    where a.user_id = (select auth.uid())
  );
$$;


ALTER FUNCTION "public"."is_visitor_dashboard_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_workspace_member"("p_workspace_id" "uuid", "p_roles" "text"[] DEFAULT NULL::"text"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select (select auth.uid()) is not null and (
    public.is_platform_admin()
    or exists (
      select 1 from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
      where m.workspace_id = p_workspace_id
        and m.user_id = (select auth.uid())
        and w.status = 'active'
        and (p_roles is null or m.role = any(p_roles))
    )
  );
$$;


ALTER FUNCTION "public"."is_workspace_member"("p_workspace_id" "uuid", "p_roles" "text"[]) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."google_ads_geo_exclusion_queue" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "visit_id" "uuid" NOT NULL,
    "site_id" "uuid" NOT NULL,
    "customer_id" "text" NOT NULL,
    "campaign_id" "text" NOT NULL,
    "visitor_id" "text",
    "ip_address" "inet",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "result_code" "text",
    "result_message" "text",
    "google_resource_name" "text",
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "processed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "google_ads_geo_exclusion_queue_attempts_check" CHECK (("attempts" >= 0)),
    CONSTRAINT "google_ads_geo_exclusion_queue_campaign_id_check" CHECK (("campaign_id" ~ '^[0-9]{4,20}$'::"text")),
    CONSTRAINT "google_ads_geo_exclusion_queue_customer_id_check" CHECK (("customer_id" ~ '^[0-9]{10}$'::"text")),
    CONSTRAINT "google_ads_geo_exclusion_queue_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'excluded'::"text", 'already_excluded'::"text", 'skipped_shared_ip'::"text", 'skipped_in_target'::"text", 'skipped_unknown_geo'::"text", 'skipped_not_public_ipv4'::"text", 'skipped_limit'::"text", 'skipped_unsupported_campaign'::"text", 'skipped_disabled'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."google_ads_geo_exclusion_queue" OWNER TO "postgres";


COMMENT ON TABLE "public"."google_ads_geo_exclusion_queue" IS 'Server-side opt-in per-campaign geo exclusion queue. Processing does not depend on the dashboard being open; ambiguous/shared IP addresses are skipped.';



CREATE OR REPLACE FUNCTION "public"."nexora_claim_geo_exclusion_jobs"("p_limit" integer DEFAULT 10, "p_visit_id" "uuid" DEFAULT NULL::"uuid") RETURNS SETOF "public"."google_ads_geo_exclusion_queue"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT q.id
    FROM public.google_ads_geo_exclusion_queue q
    WHERE (
        q.status IN ('pending','failed')
        OR (q.status = 'processing' AND q.updated_at < now() - interval '5 minutes')
      )
      AND q.next_attempt_at <= now()
      AND q.attempts < 8
      AND (p_visit_id IS NULL OR q.visit_id = p_visit_id)
    ORDER BY q.created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(coalesce(p_limit,10),100))
  )
  UPDATE public.google_ads_geo_exclusion_queue q
  SET status = 'processing', attempts = q.attempts + 1, updated_at = now(),
      result_code = NULL, result_message = NULL
  FROM picked
  WHERE q.id = picked.id
  RETURNING q.*;
END;
$$;


ALTER FUNCTION "public"."nexora_claim_geo_exclusion_jobs"("p_limit" integer, "p_visit_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."nexora_claim_geo_exclusion_jobs"("p_limit" integer, "p_visit_id" "uuid") IS 'Claims pending/failed jobs and recovers stale processing jobs older than five minutes using FOR UPDATE SKIP LOCKED; service_role only.';



CREATE OR REPLACE FUNCTION "public"."nexora_enqueue_geo_visit"("p_visit_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_visit public.visits%ROWTYPE;
  v_inserted integer := 0;
BEGIN
  SELECT * INTO v_visit FROM public.visits WHERE id = p_visit_id;
  IF NOT FOUND OR v_visit.site_id IS NULL OR v_visit.campaign_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Only paid Google Ads traffic with a known campaign ID enters the queue.
  IF NOT (
    lower(coalesce(v_visit.traffic_source,'')) = 'google_ads'
    OR nullif(v_visit.gclid,'') IS NOT NULL
    OR nullif(v_visit.gbraid,'') IS NOT NULL
    OR nullif(v_visit.wbraid,'') IS NOT NULL
    OR (lower(coalesce(v_visit.utm_source,'')) IN ('google','adwords','google ads')
        AND lower(coalesce(v_visit.utm_medium,'')) IN ('cpc','ppc','paid','paid_search','display'))
  ) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.google_ads_geo_exclusion_queue(
    visit_id, site_id, customer_id, campaign_id, visitor_id, ip_address
  )
  SELECT v_visit.id, v_visit.site_id, s.customer_id, s.campaign_id, v_visit.visitor_id, v_visit.ip_address
  FROM public.google_ads_geo_exclusion_settings s
  WHERE s.site_id = v_visit.site_id
    AND s.campaign_id = v_visit.campaign_id
    AND s.enabled = true
  ON CONFLICT (visit_id, customer_id, campaign_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;


ALTER FUNCTION "public"."nexora_enqueue_geo_visit"("p_visit_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_geo_queue_after_settings_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_visit_id uuid;
BEGIN
  IF NEW.enabled IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;
  FOR v_visit_id IN
    SELECT v.id
    FROM public.visits v
    WHERE v.site_id = NEW.site_id
      AND v.campaign_id = NEW.campaign_id
      AND v.created_at >= now() - interval '7 days'
      AND (
        lower(coalesce(v.traffic_source,'')) = 'google_ads'
        OR nullif(v.gclid,'') IS NOT NULL
        OR nullif(v.gbraid,'') IS NOT NULL
        OR nullif(v.wbraid,'') IS NOT NULL
        OR (lower(coalesce(v.utm_source,'')) IN ('google','adwords','google ads')
            AND lower(coalesce(v.utm_medium,'')) IN ('cpc','ppc','paid','paid_search','display'))
      )
    ORDER BY v.created_at DESC
    LIMIT 1000
  LOOP
    PERFORM public.nexora_enqueue_geo_visit(v_visit_id);
  END LOOP;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."nexora_geo_queue_after_settings_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_geo_queue_after_visit_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.nexora_enqueue_geo_visit(NEW.id);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."nexora_geo_queue_after_visit_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_landing_page_analytics"("p_site_id" "uuid", "p_from" timestamp with time zone DEFAULT ("now"() - '30 days'::interval), "p_to" timestamp with time zone DEFAULT "now"()) RETURNS TABLE("page_id" "uuid", "page_title" "text", "slug" "text", "page_status" "text", "template_key" "text", "campaign_id" "text", "campaign_name" "text", "visits" bigint, "unique_visitors" bigint, "paid_visits" bigint, "gclid_visits" bigint, "phone_clicks" bigint, "whatsapp_clicks" bigint, "engaged_sessions" bigint, "average_engagement_seconds" numeric, "crm_leads" bigint, "qualified_leads" bigint, "won_customers" bigint, "last_visit_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.has_active_site_analytics_access(p_site_id)
     OR NOT public.has_site_role(p_site_id, ARRAY['owner','admin','analyst']::text[]) THEN
    RAISE EXCEPTION 'Not authorized to view site analytics';
  END IF;

  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'Invalid analytics date range';
  END IF;

  RETURN QUERY
  WITH visit_agg AS (
    SELECT
      CASE
        WHEN regexp_replace(split_part(coalesce(nullif(v.landing_path, ''), '/'), '#', 1), '/+', '/', 'g') IN ('', '/') THEN '/'
        ELSE '/' || trim(both '/' FROM regexp_replace(split_part(coalesce(nullif(v.landing_path, ''), '/'), '#', 1), '/+', '/', 'g'))
      END AS path,
      count(*)::bigint AS visits,
      count(DISTINCT v.visitor_id)::bigint AS unique_visitors,
      count(*) FILTER (
        WHERE nullif(v.gclid, '') IS NOT NULL
           OR nullif(v.gbraid, '') IS NOT NULL
           OR nullif(v.wbraid, '') IS NOT NULL
           OR v.traffic_source = 'google_ads'
           OR v.ad_source = 'google_ads'
           OR nullif(v.campaign_id, '') IS NOT NULL
           OR nullif(v.ad_group_id, '') IS NOT NULL
           OR lower(coalesce(v.utm_medium, '')) IN ('cpc','ppc','paid','paid_search','paid_social','display')
      )::bigint AS paid_visits,
      count(*) FILTER (WHERE nullif(v.gclid, '') IS NOT NULL)::bigint AS gclid_visits,
      max(v.created_at) AS last_visit_at
    FROM public.visits v
    WHERE v.site_id = p_site_id
      AND v.created_at >= coalesce(p_from, now() - interval '30 days')
      AND v.created_at <= coalesce(p_to, now())
    GROUP BY 1
  ), event_sessions AS (
    SELECT
      CASE
        WHEN regexp_replace(split_part(coalesce(nullif(e.page_path, ''), '/'), '#', 1), '/+', '/', 'g') IN ('', '/') THEN '/'
        ELSE '/' || trim(both '/' FROM regexp_replace(split_part(coalesce(nullif(e.page_path, ''), '/'), '#', 1), '/+', '/', 'g'))
      END AS path,
      e.session_id,
      count(*) FILTER (WHERE e.event_name = 'phone_click')::bigint AS phone_clicks,
      count(*) FILTER (WHERE e.event_name = 'whatsapp_click')::bigint AS whatsapp_clicks,
      bool_or(e.event_name IN ('page_engagement','scroll_depth')) AS engaged,
      max(e.engagement_ms) FILTER (WHERE e.event_name = 'page_engagement') AS session_engagement_ms
    FROM public.visit_events e
    WHERE e.site_id = p_site_id
      AND e.created_at >= coalesce(p_from, now() - interval '30 days')
      AND e.created_at <= coalesce(p_to, now())
    GROUP BY 1, e.session_id
  ), event_agg AS (
    SELECT
      es.path,
      sum(es.phone_clicks)::bigint AS phone_clicks,
      sum(es.whatsapp_clicks)::bigint AS whatsapp_clicks,
      count(*) FILTER (WHERE es.engaged)::bigint AS engaged_sessions,
      round((avg(es.session_engagement_ms) FILTER (WHERE es.session_engagement_ms > 0) / 1000.0)::numeric, 1) AS average_engagement_seconds
    FROM event_sessions es
    GROUP BY es.path
  ), crm_agg AS (
    SELECT
      lp.id AS page_id,
      count(cl.id)::bigint AS crm_leads,
      count(cl.id) FILTER (WHERE cl.qualification_status = 'qualified' OR cl.status = 'qualified')::bigint AS qualified_leads,
      count(cl.id) FILTER (WHERE cl.status = 'won')::bigint AS won_customers
    FROM public.landing_pages lp
    LEFT JOIN public.crm_leads cl
      ON cl.site_id = lp.site_id
     AND cl.created_at >= coalesce(p_from, now() - interval '30 days')
     AND cl.created_at <= coalesce(p_to, now())
     AND cl.status <> 'spam'
     AND cl.qualification_status <> 'spam'
     AND (
       cl.source_landing_page_id = lp.id
       OR (
         cl.source_landing_page_id IS NULL
         AND CASE
           WHEN regexp_replace(split_part(coalesce(nullif(cl.landing_path, ''), '/'), '#', 1), '/+', '/', 'g') IN ('', '/') THEN '/'
           ELSE '/' || trim(both '/' FROM regexp_replace(split_part(coalesce(nullif(cl.landing_path, ''), '/'), '#', 1), '/+', '/', 'g'))
         END = '/' || lp.slug
       )
     )
    WHERE lp.site_id = p_site_id
    GROUP BY lp.id
  ), homepage_crm AS (
    SELECT
      count(cl.id)::bigint AS crm_leads,
      count(cl.id) FILTER (WHERE cl.qualification_status = 'qualified' OR cl.status = 'qualified')::bigint AS qualified_leads,
      count(cl.id) FILTER (WHERE cl.status = 'won')::bigint AS won_customers
    FROM public.crm_leads cl
    WHERE cl.site_id = p_site_id
      AND cl.created_at >= coalesce(p_from, now() - interval '30 days')
      AND cl.created_at <= coalesce(p_to, now())
      AND cl.status <> 'spam'
      AND cl.qualification_status <> 'spam'
      AND cl.source_landing_page_id IS NULL
      AND nullif(trim(cl.landing_path), '') IS NOT NULL
      AND CASE
        WHEN regexp_replace(split_part(coalesce(nullif(cl.landing_path, ''), '/'), '#', 1), '/+', '/', 'g') IN ('', '/') THEN '/'
        ELSE '/' || trim(both '/' FROM regexp_replace(split_part(coalesce(nullif(cl.landing_path, ''), '/'), '#', 1), '/+', '/', 'g'))
      END = '/'
  ), page_rows AS (
    SELECT
      lp.id AS page_id,
      lp.page_title,
      lp.slug,
      lp.status AS page_status,
      lp.template_key,
      lp.campaign_id,
      lp.campaign_name,
      coalesce(va.visits, 0)::bigint AS visits,
      coalesce(va.unique_visitors, 0)::bigint AS unique_visitors,
      coalesce(va.paid_visits, 0)::bigint AS paid_visits,
      coalesce(va.gclid_visits, 0)::bigint AS gclid_visits,
      coalesce(ea.phone_clicks, 0)::bigint AS phone_clicks,
      coalesce(ea.whatsapp_clicks, 0)::bigint AS whatsapp_clicks,
      coalesce(ea.engaged_sessions, 0)::bigint AS engaged_sessions,
      coalesce(ea.average_engagement_seconds, 0)::numeric AS average_engagement_seconds,
      coalesce(ca.crm_leads, 0)::bigint AS crm_leads,
      coalesce(ca.qualified_leads, 0)::bigint AS qualified_leads,
      coalesce(ca.won_customers, 0)::bigint AS won_customers,
      va.last_visit_at
    FROM public.landing_pages lp
    LEFT JOIN visit_agg va ON va.path = '/' || lp.slug
    LEFT JOIN event_agg ea ON ea.path = '/' || lp.slug
    LEFT JOIN crm_agg ca ON ca.page_id = lp.id
    WHERE lp.site_id = p_site_id

    UNION ALL

    SELECT
      NULL::uuid AS page_id,
      'الصفحة الرئيسية'::text AS page_title,
      ''::text AS slug,
      'homepage'::text AS page_status,
      'site_home'::text AS template_key,
      NULL::text AS campaign_id,
      NULL::text AS campaign_name,
      coalesce(va.visits, 0)::bigint AS visits,
      coalesce(va.unique_visitors, 0)::bigint AS unique_visitors,
      coalesce(va.paid_visits, 0)::bigint AS paid_visits,
      coalesce(va.gclid_visits, 0)::bigint AS gclid_visits,
      coalesce(ea.phone_clicks, 0)::bigint AS phone_clicks,
      coalesce(ea.whatsapp_clicks, 0)::bigint AS whatsapp_clicks,
      coalesce(ea.engaged_sessions, 0)::bigint AS engaged_sessions,
      coalesce(ea.average_engagement_seconds, 0)::numeric AS average_engagement_seconds,
      coalesce(hc.crm_leads, 0)::bigint AS crm_leads,
      coalesce(hc.qualified_leads, 0)::bigint AS qualified_leads,
      coalesce(hc.won_customers, 0)::bigint AS won_customers,
      va.last_visit_at
    FROM (SELECT 1) seed
    LEFT JOIN visit_agg va ON va.path = '/'
    LEFT JOIN event_agg ea ON ea.path = '/'
    CROSS JOIN homepage_crm hc
  )
  SELECT
    r.page_id, r.page_title, r.slug, r.page_status, r.template_key,
    r.campaign_id, r.campaign_name, r.visits, r.unique_visitors,
    r.paid_visits, r.gclid_visits, r.phone_clicks, r.whatsapp_clicks,
    r.engaged_sessions, r.average_engagement_seconds, r.crm_leads,
    r.qualified_leads, r.won_customers, r.last_visit_at
  FROM page_rows r
  ORDER BY CASE WHEN r.page_status = 'homepage' THEN 0 ELSE 1 END,
           r.visits DESC,
           r.page_title;
END;
$$;


ALTER FUNCTION "public"."nexora_landing_page_analytics"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."nexora_landing_page_analytics"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) IS 'Aggregated page-level analytics. Never returns raw IP addresses or click identifiers.';



CREATE OR REPLACE FUNCTION "public"."nexora_site_analytics_summary"("p_site_id" "uuid", "p_from" timestamp with time zone DEFAULT ("now"() - '30 days'::interval), "p_to" timestamp with time zone DEFAULT "now"()) RETURNS TABLE("visits" bigint, "unique_visitors" bigint, "paid_visits" bigint, "gclid_visits" bigint, "phone_clicks" bigint, "whatsapp_clicks" bigint, "engaged_sessions" bigint, "crm_leads" bigint, "qualified_leads" bigint, "won_customers" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null
     or not public.has_active_site_analytics_access(p_site_id)
     or not public.has_site_role(p_site_id, array['owner','admin','analyst']::text[]) then
    raise exception 'Not authorized to view site analytics';
  end if;

  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid analytics date range';
  end if;

  return query
  with visit_summary as (
    select
      count(*)::bigint as visits,
      count(distinct v.visitor_id)::bigint as unique_visitors,
      count(*) filter (where nullif(v.gclid,'') is not null or nullif(v.gbraid,'') is not null or nullif(v.wbraid,'') is not null or v.traffic_source='google_ads' or v.ad_source='google_ads' or nullif(v.campaign_id,'') is not null or nullif(v.ad_group_id,'') is not null or lower(coalesce(v.utm_medium,'')) in ('cpc','ppc','paid','paid_search','paid_social','display'))::bigint as paid_visits,
      count(*) filter (where nullif(v.gclid,'') is not null)::bigint as gclid_visits
    from public.visits v
    where v.site_id=p_site_id
      and v.created_at>=coalesce(p_from,now()-interval '30 days')
      and v.created_at<=coalesce(p_to,now())
  ), event_summary as (
    select
      count(*) filter (where e.event_name='phone_click')::bigint as phone_clicks,
      count(*) filter (where e.event_name='whatsapp_click')::bigint as whatsapp_clicks,
      count(distinct e.session_id) filter (where e.event_name in ('page_engagement','scroll_depth'))::bigint as engaged_sessions
    from public.visit_events e
    where e.site_id=p_site_id
      and e.created_at>=coalesce(p_from,now()-interval '30 days')
      and e.created_at<=coalesce(p_to,now())
  ), crm_summary as (
    select
      count(*) filter (where cl.status<>'spam' and cl.qualification_status<>'spam')::bigint as crm_leads,
      count(*) filter (where cl.status<>'spam' and cl.qualification_status<>'spam' and (cl.qualification_status='qualified' or cl.status='qualified'))::bigint as qualified_leads,
      count(*) filter (where cl.status='won' and cl.status<>'spam' and cl.qualification_status<>'spam')::bigint as won_customers
    from public.crm_leads cl
    where cl.site_id=p_site_id
      and cl.created_at>=coalesce(p_from,now()-interval '30 days')
      and cl.created_at<=coalesce(p_to,now())
  )
  select v.visits,v.unique_visitors,v.paid_visits,v.gclid_visits,
         e.phone_clicks,e.whatsapp_clicks,e.engaged_sessions,
         c.crm_leads,c.qualified_leads,c.won_customers
  from visit_summary v cross join event_summary e cross join crm_summary c;
end;
$$;


ALTER FUNCTION "public"."nexora_site_analytics_summary"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_touch_landing_page_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$ begin new.updated_at=now(); if auth.uid() is not null then new.updated_by=auth.uid(); end if; return new; end; $$;


ALTER FUNCTION "public"."nexora_touch_landing_page_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_validate_crm_landing_attribution"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare v_slug text; v_page_site uuid;
begin
  if new.source_landing_page_id is not null then
    select lp.slug, lp.site_id into v_slug, v_page_site
      from public.landing_pages lp where lp.id = new.source_landing_page_id;
    if not found or v_page_site <> new.site_id then
      raise exception 'CRM landing page must belong to the same site';
    end if;
    new.landing_path := '/' || v_slug;
  end if;
  if new.landing_path is not null and (length(new.landing_path) > 800 or left(new.landing_path,1) <> '/') then
    raise exception 'Invalid CRM landing path';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."nexora_validate_crm_landing_attribution"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."nexora_validate_crm_lead"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_visit_site_id uuid;
  v_visit_visitor_id text;
begin
  if tg_op = 'UPDATE' then
    if new.site_id <> old.site_id then
      raise exception 'CRM lead site_id cannot be changed';
    end if;
  end if;

  if new.assigned_user_id is not null and not exists (
    select 1
    from public.sites s
    join public.workspace_members wm on wm.workspace_id = s.workspace_id
    where s.id = new.site_id and wm.user_id = new.assigned_user_id
  ) then
    raise exception 'Assigned CRM user must belong to the site workspace';
  end if;

  if new.source_visit_id is not null then
    select v.site_id, v.visitor_id
      into v_visit_site_id, v_visit_visitor_id
      from public.visits v
      where v.id = new.source_visit_id;
    if not found or v_visit_site_id <> new.site_id then
      raise exception 'Source visit must belong to the same site as the CRM lead';
    end if;
    if new.visitor_id is not null and new.visitor_id <> v_visit_visitor_id then
      raise exception 'Visitor ID must match the selected source visit';
    end if;
    new.visitor_id := coalesce(new.visitor_id, v_visit_visitor_id);
  elsif new.visitor_id is not null then
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.visitor_id is distinct from old.visitor_id) then
      if not exists (
        select 1 from public.visits v
        where v.site_id = new.site_id and v.visitor_id = new.visitor_id
      ) then
        raise exception 'Visitor ID must belong to the selected site';
      end if;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."nexora_validate_crm_lead"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_nexora_tracking_diagnostic"("p_site_id" "uuid", "p_component" "text", "p_error_code" "text", "p_page_path" "text", "p_http_status" integer DEFAULT NULL::integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_component not in ('tracker','landing_page','integration') then
    raise exception 'Invalid diagnostic component';
  end if;
  if p_error_code not in (
    'visit_network_error','visit_http_error',
    'events_network_error','events_http_error',
    'presence_network_error','presence_http_error',
    'asset_load_error','replay_load_error'
  ) then
    raise exception 'Invalid diagnostic code';
  end if;
  if p_page_path is null or length(p_page_path) < 1 or length(p_page_path) > 800 then
    raise exception 'Invalid diagnostic page path';
  end if;
  if p_http_status is not null and p_http_status not between 100 and 599 then
    raise exception 'Invalid HTTP status';
  end if;

  insert into public.tracking_diagnostics(
    site_id, component, error_code, page_path, last_http_status,
    severity, status, occurrence_count, first_seen_at, last_seen_at, updated_at
  ) values (
    p_site_id, p_component, p_error_code, p_page_path, p_http_status,
    case when p_http_status is not null and p_http_status >= 400 then 'error' else 'warning' end,
    'resolved', 1, now(), now(), now()
  )
  on conflict (site_id, component, error_code, page_path)
  do update set
    last_http_status = excluded.last_http_status,
    severity = excluded.severity,
    status = 'resolved',
    occurrence_count = least(public.tracking_diagnostics.occurrence_count + 1, 2147483647),
    last_seen_at = now(),
    updated_at = now();
end;
$$;


ALTER FUNCTION "public"."record_nexora_tracking_diagnostic"("p_site_id" "uuid", "p_component" "text", "p_error_code" "text", "p_page_path" "text", "p_http_status" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rename_workspace_site"("p_site_id" "uuid", "p_new_name" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_name text := btrim(coalesce(p_new_name, ''));
  v_workspace_id uuid;
begin
  if v_name is null or length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Site name must contain between 2 and 120 characters';
  end if;
  select s.workspace_id into v_workspace_id
  from public.sites s
  where s.id = p_site_id and s.is_active = true;
  if v_workspace_id is null then raise exception 'Site not found or inactive'; end if;
  if not public.has_site_role(p_site_id, array['owner','admin']) then
    raise exception 'Only workspace owners and administrators can rename a site';
  end if;
  update public.sites set name = v_name where id = p_site_id;
  return v_name;
end;
$$;


ALTER FUNCTION "public"."rename_workspace_site"("p_site_id" "uuid", "p_new_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_google_ads_account_change"("p_site_id" "uuid", "p_customer_id" "text", "p_note" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_workspace_id uuid;
  v_customer_digits text;
  v_customer_name text;
  v_connection_workspace uuid;
  v_refresh_secret_id uuid;
  v_current_customer_id text;
  v_request_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.has_site_role(p_site_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'Only workspace owners and administrators can request an account change';
  END IF;
  IF NOT public.has_active_site_analytics_access(p_site_id) THEN
    RAISE EXCEPTION 'An active site subscription is required';
  END IF;
  SELECT s.workspace_id INTO v_workspace_id
  FROM public.sites s
  WHERE s.id = p_site_id AND s.is_active = true;
  IF v_workspace_id IS NULL THEN
    RAISE EXCEPTION 'Site not found or inactive';
  END IF;

  v_customer_digits := regexp_replace(coalesce(p_customer_id, ''), '[^0-9]', '', 'g');
  IF v_customer_digits !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'Google Ads Customer ID must contain 10 digits';
  END IF;

  SELECT gc.descriptive_name, c.workspace_id, c.refresh_token_secret_id
    INTO v_customer_name, v_connection_workspace, v_refresh_secret_id
  FROM public.google_ads_customers gc
  JOIN public.google_ads_oauth_connections c ON c.id = gc.connection_id
  WHERE gc.customer_id = v_customer_digits
    AND c.workspace_id = v_workspace_id
    AND c.connection_status = 'connected'
    AND c.refresh_token_secret_id IS NOT NULL
  ORDER BY gc.last_synced_at DESC NULLS LAST, gc.created_at DESC
  LIMIT 1;
  IF NOT FOUND OR v_connection_workspace IS DISTINCT FROM v_workspace_id OR v_refresh_secret_id IS NULL THEN
    RAISE EXCEPTION 'The requested account is not available under a connected Google account in this workspace';
  END IF;

  SELECT gc.customer_id INTO v_current_customer_id
  FROM public.site_google_ads_accounts sa
  JOIN public.google_ads_customers gc ON gc.id = sa.google_ads_customer_id
  WHERE sa.site_id = p_site_id AND sa.is_primary = true
  LIMIT 1;
  IF v_current_customer_id = v_customer_digits THEN
    RAISE EXCEPTION 'This account is already connected to the site';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.google_ads_account_change_requests r
    WHERE r.site_id = p_site_id AND r.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A Google Ads account change request is already pending for this site';
  END IF;

  INSERT INTO public.google_ads_account_change_requests(
    workspace_id, site_id, requested_by, current_customer_id,
    requested_customer_id, requested_customer_name, request_note
  ) VALUES (
    v_workspace_id, p_site_id, (SELECT auth.uid()), v_current_customer_id,
    v_customer_digits, nullif(left(coalesce(v_customer_name, ''), 200), ''),
    nullif(left(coalesce(p_note, ''), 500), '')
  ) RETURNING id INTO v_request_id;
  RETURN v_request_id;
END;
$_$;


ALTER FUNCTION "public"."request_google_ads_account_change"("p_site_id" "uuid", "p_customer_id" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_workspace_plan"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text" DEFAULT NULL::"text", "p_customer_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_plan_id uuid;
  v_request_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not public.is_workspace_member(p_workspace_id, array['owner','admin']) then raise exception 'Workspace permission denied'; end if;
  if exists (
    select 1 from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.status = 'active'
      and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now())
  ) then raise exception 'Workspace already has an active subscription'; end if;
  select id into v_plan_id from public.plans where code = p_plan_code and is_active = true and is_public = true;
  if v_plan_id is null then raise exception 'Plan is not available'; end if;
  if exists (select 1 from public.subscription_requests r where r.workspace_id = p_workspace_id and r.status = 'pending') then
    raise exception 'There is already a pending subscription request';
  end if;
  insert into public.subscription_requests(workspace_id, plan_id, requested_by, contact_phone, customer_note)
  values (p_workspace_id, v_plan_id, (select auth.uid()), nullif(left(btrim(coalesce(p_contact_phone,'')), 40), ''), nullif(left(btrim(coalesce(p_customer_note,'')), 1000), ''))
  returning id into v_request_id;
  return v_request_id;
end;
$$;


ALTER FUNCTION "public"."request_workspace_plan"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_workspace_plan_upgrade"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text" DEFAULT NULL::"text", "p_customer_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_current_plan_id uuid;
  v_plan_id uuid;
  v_request_id uuid;
  v_phone text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_workspace_id IS NULL THEN
    RAISE EXCEPTION 'Workspace is required';
  END IF;

  -- Serialize requests for this workspace so rapid double-clicks cannot create duplicates.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text, 0));

  IF NOT public.is_workspace_member(p_workspace_id, ARRAY['owner','admin']) THEN
    RAISE EXCEPTION 'Workspace permission denied';
  END IF;

  SELECT s.plan_id INTO v_current_plan_id
  FROM public.subscriptions AS s
  WHERE s.workspace_id = p_workspace_id
    AND s.status = 'active'
    AND s.starts_at <= pg_catalog.now()
    AND (s.ends_at IS NULL OR s.ends_at > pg_catalog.now())
  ORDER BY s.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_current_plan_id IS NULL THEN
    RAISE EXCEPTION 'An active subscription is required to request an upgrade';
  END IF;

  SELECT p.id INTO v_plan_id
  FROM public.plans AS p
  WHERE p.code = p_plan_code AND p.is_active = true AND p.is_public = true
  LIMIT 1;

  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'Plan is not available';
  END IF;

  IF v_plan_id = v_current_plan_id THEN
    RAISE EXCEPTION 'Selected plan is already active';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscription_requests AS r
    WHERE r.workspace_id = p_workspace_id AND r.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'There is already a pending subscription request';
  END IF;

  v_phone := NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_contact_phone, '')), 40), '');
  INSERT INTO public.subscription_requests(
    workspace_id, plan_id, requested_by, contact_phone, customer_note, request_type
  )
  VALUES (
    p_workspace_id, v_plan_id, (SELECT auth.uid()), v_phone,
    NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_customer_note, '')), 1000), ''),
    'upgrade'
  )
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;


ALTER FUNCTION "public"."request_workspace_plan_upgrade"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rotate_workspace_site_key"("p_site_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_workspace_id uuid;
  v_site_key text;
  v_site_key_hash text;
  v_site_name text;
  v_domain text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  select s.workspace_id into v_workspace_id
  from public.sites s
  join public.workspaces w on w.id = s.workspace_id
  where s.id = p_site_id and s.is_active = true and w.status = 'active';
  if v_workspace_id is null then
    raise exception 'Site not found or inactive';
  end if;
  if not public.is_workspace_member(v_workspace_id, array['owner','admin']) then
    raise exception 'Workspace permission denied';
  end if;

  v_site_key := 'nx_' || encode(extensions.gen_random_bytes(32), 'hex');
  v_site_key_hash := encode(extensions.digest(convert_to(v_site_key, 'UTF8'), 'sha256'), 'hex');
  update public.sites
  set site_key_hash = v_site_key_hash,
      tracking_key_issued = true,
      tracking_status = 'pending'
  where id = p_site_id
  returning name, domain into v_site_name, v_domain;

  return jsonb_build_object(
    'site_id', p_site_id,
    'site_name', v_site_name,
    'domain', v_domain,
    'site_key', v_site_key
  );
end;
$$;


ALTER FUNCTION "public"."rotate_workspace_site_key"("p_site_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_site_google_ads_primary_account"("p_site_id" "uuid", "p_google_ads_customer_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_workspace_id uuid;
  v_customer_workspace_id uuid;
  v_connection_status text;
  v_refresh_secret_id uuid;
  v_existing_customer_id uuid;
BEGIN
  IF NOT public.has_site_role(p_site_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'Only workspace owners and administrators can connect Google Ads accounts';
  END IF;
  IF NOT public.has_active_site_analytics_access(p_site_id) THEN
    RAISE EXCEPTION 'An active site subscription is required';
  END IF;

  SELECT s.workspace_id INTO v_workspace_id
  FROM public.sites s
  WHERE s.id = p_site_id AND s.is_active = true;
  IF v_workspace_id IS NULL THEN
    RAISE EXCEPTION 'Site not found or inactive';
  END IF;

  SELECT sa.google_ads_customer_id INTO v_existing_customer_id
  FROM public.site_google_ads_accounts sa
  WHERE sa.site_id = p_site_id AND sa.is_primary = true
  LIMIT 1;
  IF v_existing_customer_id IS NOT NULL
     AND v_existing_customer_id IS DISTINCT FROM p_google_ads_customer_id
     AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Changing the selected Google Ads account requires platform-admin approval';
  END IF;

  SELECT c.workspace_id, c.connection_status, c.refresh_token_secret_id
    INTO v_customer_workspace_id, v_connection_status, v_refresh_secret_id
  FROM public.google_ads_customers gc
  JOIN public.google_ads_oauth_connections c ON c.id = gc.connection_id
  WHERE gc.id = p_google_ads_customer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Google Ads account was not found'; END IF;
  IF v_customer_workspace_id IS DISTINCT FROM v_workspace_id THEN RAISE EXCEPTION 'Google Ads account belongs to another workspace'; END IF;
  IF v_connection_status <> 'connected' OR v_refresh_secret_id IS NULL THEN RAISE EXCEPTION 'Google Ads connection is not active. Reconnect Google Ads'; END IF;

  UPDATE public.site_google_ads_accounts
  SET is_primary = false
  WHERE site_id = p_site_id AND is_primary = true;
  INSERT INTO public.site_google_ads_accounts(site_id, google_ads_customer_id, is_primary)
  VALUES (p_site_id, p_google_ads_customer_id, true)
  ON CONFLICT (site_id, google_ads_customer_id)
  DO UPDATE SET is_primary = true;
  RETURN true;
END;
$$;


ALTER FUNCTION "public"."set_site_google_ads_primary_account"("p_site_id" "uuid", "p_google_ads_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."store_google_ads_refresh_token"("p_connection_id" "uuid", "p_refresh_token" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
    v_secret_id uuid;
begin
    if p_refresh_token is null or length(trim(p_refresh_token)) < 20 then
        raise exception 'Invalid refresh token';
    end if;

    if not exists (
        select 1
        from public.google_ads_oauth_connections
        where id = p_connection_id
    ) then
        raise exception 'OAuth connection not found';
    end if;

    v_secret_id := vault.create_secret(
        p_refresh_token,
        'google_ads_refresh_' || replace(gen_random_uuid()::text, '-', ''),
        'Google Ads OAuth refresh token'
    );

    update public.google_ads_oauth_connections
    set
        refresh_token_secret_id = v_secret_id,
        connection_status = 'connected',
        updated_at = now()
    where id = p_connection_id;

    return v_secret_id;
end;
$$;


ALTER FUNCTION "public"."store_google_ads_refresh_token"("p_connection_id" "uuid", "p_refresh_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."store_google_ads_refresh_token"("p_secret" "text", "p_name" "text", "p_description" "text" DEFAULT ''::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
    v_secret_id uuid;
begin
    select vault.create_secret(
        p_secret,
        p_name,
        p_description,
        null
    )
    into v_secret_id;

    return v_secret_id;
end;
$$;


ALTER FUNCTION "public"."store_google_ads_refresh_token"("p_secret" "text", "p_name" "text", "p_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_nexora_landing_page_lead"("p_page_id" "uuid", "p_request_hash" "text", "p_full_name" "text", "p_phone" "text", "p_email" "text", "p_details" "text", "p_visitor_id" "text", "p_consent" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare v_page public.landing_pages%rowtype; v_visit_id uuid; v_valid_visitor text; v_lead_id uuid; v_recent integer;
begin
  if p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid request fingerprint'; end if;
  if p_consent is distinct from true then raise exception 'Consent is required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_page_id::text || ':' || p_request_hash,0));
  if nullif(btrim(coalesce(p_full_name,'')),'') is null or length(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g')) not between 8 and 16 then raise exception 'Name and a valid phone number are required'; end if;
  select * into v_page from public.landing_pages where id=p_page_id and status='published';
  if not found then raise exception 'Published landing page not found'; end if;
  select count(*) into v_recent from public.landing_page_submissions where page_id=p_page_id and request_hash=p_request_hash and created_at>now()-interval '1 hour';
  if v_recent>=5 then raise exception 'Rate limit reached'; end if;
  if p_visitor_id is not null then
    select visitor_id into v_valid_visitor from public.visits where site_id=v_page.site_id and visitor_id=p_visitor_id order by created_at desc limit 1;
    if v_valid_visitor is not null then select id into v_visit_id from public.visits where site_id=v_page.site_id and visitor_id=v_valid_visitor order by created_at desc limit 1; end if;
  end if;
  insert into public.crm_leads(site_id,visitor_id,source_visit_id,full_name,phone,email,status,qualification_status,notes,source_landing_page_id,landing_path,source_campaign_id,source_campaign_name)
  values(v_page.site_id,v_valid_visitor,v_visit_id,left(btrim(p_full_name),160),left(btrim(p_phone),40),nullif(left(btrim(coalesce(p_email,'')),254),''),'new','unreviewed',
    concat('طلب من صفحة الهبوط /',v_page.slug,case when nullif(btrim(coalesce(p_details,'')),'') is not null then E'\n\nتفاصيل العميل: '||left(btrim(p_details),1500) else '' end),
    v_page.id,'/'||v_page.slug,v_page.campaign_id,v_page.campaign_name)
  returning id into v_lead_id;
  insert into public.crm_lead_activities(site_id,lead_id,activity_type,description,metadata)
  values(v_page.site_id,v_lead_id,'note','تم استلام طلب من نموذج صفحة الهبوط.',jsonb_build_object('landing_page_id',v_page.id,'landing_path','/'||v_page.slug,'campaign_id',v_page.campaign_id));
  insert into public.landing_page_submissions(site_id,page_id,crm_lead_id,request_hash) values(v_page.site_id,v_page.id,v_lead_id,p_request_hash);
  return jsonb_build_object('success',true,'lead_id',v_lead_id);
end;
$_$;


ALTER FUNCTION "public"."submit_nexora_landing_page_lead"("p_page_id" "uuid", "p_request_hash" "text", "p_full_name" "text", "p_phone" "text", "p_email" "text", "p_details" "text", "p_visitor_id" "text", "p_consent" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."touch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin new.updated_at = now(); return new; end; $$;


ALTER FUNCTION "public"."touch_updated_at"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."analytics_admins" (
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "private"."analytics_admins" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."presence_rate_limits" (
    "ip_address" "inet" NOT NULL,
    "window_start" timestamp with time zone NOT NULL,
    "hits" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "private"."presence_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."tracking_rate_limits" (
    "ip_address" "inet" NOT NULL,
    "window_start" timestamp with time zone NOT NULL,
    "hits" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "private"."tracking_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ai_visitor_reviews" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "visitor_id" "text" NOT NULL,
    "reviewer_user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "review_outcome" "text" NOT NULL,
    "review_notes" "text",
    "risk_score" smallint,
    "lead_score" smallint,
    "data_coverage" "text",
    "risk_reasons" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "lead_reasons" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "algorithm_version" "text" DEFAULT 'rules-v1'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ai_visitor_reviews_algorithm_version_check" CHECK (("length"("algorithm_version") <= 40)),
    CONSTRAINT "ai_visitor_reviews_data_coverage_check" CHECK ((("data_coverage" IS NULL) OR ("data_coverage" = ANY (ARRAY['منخفضة'::"text", 'متوسطة'::"text", 'جيدة'::"text"])))),
    CONSTRAINT "ai_visitor_reviews_lead_reasons_check" CHECK (("jsonb_typeof"("lead_reasons") = 'array'::"text")),
    CONSTRAINT "ai_visitor_reviews_lead_score_check" CHECK ((("lead_score" IS NULL) OR (("lead_score" >= 0) AND ("lead_score" <= 100)))),
    CONSTRAINT "ai_visitor_reviews_review_notes_check" CHECK ((("review_notes" IS NULL) OR ("length"("review_notes") <= 1000))),
    CONSTRAINT "ai_visitor_reviews_review_outcome_check" CHECK (("review_outcome" = ANY (ARRAY['qualified_lead'::"text", 'contacted'::"text", 'converted_customer'::"text", 'not_interested'::"text", 'suspicious_activity'::"text", 'confirmed_spam'::"text", 'confirmed_automation'::"text", 'unknown'::"text"]))),
    CONSTRAINT "ai_visitor_reviews_risk_reasons_check" CHECK (("jsonb_typeof"("risk_reasons") = 'array'::"text")),
    CONSTRAINT "ai_visitor_reviews_risk_score_check" CHECK ((("risk_score" IS NULL) OR (("risk_score" >= 0) AND ("risk_score" <= 100)))),
    CONSTRAINT "ai_visitor_reviews_visitor_id_check" CHECK ((("length"("btrim"("visitor_id")) >= 1) AND ("length"("btrim"("visitor_id")) <= 200)))
);


ALTER TABLE "public"."ai_visitor_reviews" OWNER TO "postgres";


COMMENT ON TABLE "public"."ai_visitor_reviews" IS 'Append-only human labels and AI score snapshots for NEXORA visitor-quality review.';



COMMENT ON COLUMN "public"."ai_visitor_reviews"."review_outcome" IS 'Human-confirmed outcome; suspicious_activity is not the same as confirmed_spam or confirmed_automation.';



COMMENT ON COLUMN "public"."ai_visitor_reviews"."risk_score" IS 'Behavioral rules score captured at review time; NULL when event tracking was unavailable.';



COMMENT ON COLUMN "public"."ai_visitor_reviews"."lead_score" IS 'Lead intent estimate captured at review time; it is not proof of a sale.';



CREATE TABLE IF NOT EXISTS "public"."click_quality_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "customer_id" "text" NOT NULL,
    "campaign_id" "text",
    "landing_path" "text",
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "summary" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "generated_message" "text" NOT NULL,
    "generated_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "click_quality_reports_customer_id_check" CHECK (("customer_id" ~ '^[0-9]{10}$'::"text")),
    CONSTRAINT "click_quality_reports_date_order" CHECK (("end_date" >= "start_date"))
);


ALTER TABLE "public"."click_quality_reports" OWNER TO "postgres";


COMMENT ON TABLE "public"."click_quality_reports" IS 'NEXORA: generated click-quality investigation reports. Stores summary and message, not raw IP/GCLID evidence.';



CREATE TABLE IF NOT EXISTS "public"."crm_lead_activities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "activity_type" "text" NOT NULL,
    "description" "text" NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_activity_site_lead_consistency" CHECK (("site_id" IS NOT NULL)),
    CONSTRAINT "crm_lead_activities_activity_type_check" CHECK (("activity_type" = ANY (ARRAY['note'::"text", 'call'::"text", 'whatsapp'::"text", 'email'::"text", 'status_change'::"text", 'follow_up'::"text", 'sale'::"text"])))
);


ALTER TABLE "public"."crm_lead_activities" OWNER TO "postgres";


COMMENT ON TABLE "public"."crm_lead_activities" IS 'NEXORA: timestamped CRM communication, notes, follow-ups, and verified sale activities.';



CREATE TABLE IF NOT EXISTS "public"."crm_leads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "visitor_id" "text",
    "source_visit_id" "uuid",
    "full_name" "text",
    "phone" "text",
    "email" "text",
    "status" "text" DEFAULT 'new'::"text" NOT NULL,
    "qualification_status" "text" DEFAULT 'unreviewed'::"text" NOT NULL,
    "deal_value" numeric(12,2),
    "currency_code" "text" DEFAULT 'SAR'::"text" NOT NULL,
    "notes" "text",
    "assigned_user_id" "uuid",
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "updated_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "next_follow_up_at" timestamp with time zone,
    "source_landing_page_id" "uuid",
    "landing_path" "text",
    "source_campaign_id" "text",
    "source_campaign_name" "text",
    CONSTRAINT "crm_leads_contact_present" CHECK (((NULLIF("btrim"(COALESCE("full_name", ''::"text")), ''::"text") IS NOT NULL) OR (NULLIF("btrim"(COALESCE("phone", ''::"text")), ''::"text") IS NOT NULL) OR (NULLIF("btrim"(COALESCE("email", ''::"text")), ''::"text") IS NOT NULL) OR ("visitor_id" IS NOT NULL))),
    CONSTRAINT "crm_leads_currency_code_check" CHECK (("currency_code" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "crm_leads_deal_value_check" CHECK ((("deal_value" IS NULL) OR ("deal_value" >= (0)::numeric))),
    CONSTRAINT "crm_leads_qualification_status_check" CHECK (("qualification_status" = ANY (ARRAY['unreviewed'::"text", 'qualified'::"text", 'unqualified'::"text", 'spam'::"text"]))),
    CONSTRAINT "crm_leads_status_check" CHECK (("status" = ANY (ARRAY['new'::"text", 'qualified'::"text", 'contacted'::"text", 'won'::"text", 'lost'::"text", 'spam'::"text"])))
);


ALTER TABLE "public"."crm_leads" OWNER TO "postgres";


COMMENT ON TABLE "public"."crm_leads" IS 'NEXORA: site-scoped CRM leads; visitor interaction signals are not automatically treated as qualified leads or sales.';



COMMENT ON COLUMN "public"."crm_leads"."next_follow_up_at" IS 'NEXORA CRM: next scheduled human follow-up time. This is a reminder date, not evidence that contact occurred.';



CREATE TABLE IF NOT EXISTS "public"."google_ads_account_change_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workspace_id" "uuid" NOT NULL,
    "site_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "current_customer_id" "text",
    "requested_customer_id" "text" NOT NULL,
    "requested_customer_name" "text",
    "request_note" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "admin_note" "text",
    "handled_by" "uuid",
    "handled_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "google_ads_account_change_requests_requested_customer_id_check" CHECK (("requested_customer_id" ~ '^[0-9]{10}$'::"text")),
    CONSTRAINT "google_ads_account_change_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."google_ads_account_change_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."google_ads_account_change_requests" IS 'Customer-submitted Google Ads account replacement requests. Existing account stays active until platform-admin approval.';



CREATE TABLE IF NOT EXISTS "public"."google_ads_customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "connection_id" "uuid" NOT NULL,
    "customer_id" "text" NOT NULL,
    "descriptive_name" "text",
    "currency_code" "text",
    "time_zone" "text",
    "is_manager" boolean DEFAULT false NOT NULL,
    "last_synced_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "google_ads_customers_customer_id_check" CHECK (("customer_id" ~ '^[0-9]{10}$'::"text"))
);


ALTER TABLE "public"."google_ads_customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."google_ads_geo_exclusion_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "customer_id" "text" NOT NULL,
    "campaign_id" "text" NOT NULL,
    "campaign_name" "text",
    "allowed_country_code" "text" DEFAULT 'SA'::"text" NOT NULL,
    "allowed_cities" "text"[] DEFAULT ARRAY[]::"text"[] NOT NULL,
    "enabled" boolean DEFAULT false NOT NULL,
    "created_by_user_id" "uuid" DEFAULT "auth"."uid"(),
    "updated_by_user_id" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "google_ads_geo_exclusion_settings_allowed_country_code_check" CHECK (("allowed_country_code" ~ '^[A-Z]{2}$'::"text")),
    CONSTRAINT "google_ads_geo_exclusion_settings_campaign_id_check" CHECK (("campaign_id" ~ '^[0-9]{4,20}$'::"text")),
    CONSTRAINT "google_ads_geo_exclusion_settings_customer_id_check" CHECK (("customer_id" ~ '^[0-9]{10}$'::"text")),
    CONSTRAINT "google_ads_geo_settings_city_count" CHECK ((("cardinality"("allowed_cities") >= 0) AND ("cardinality"("allowed_cities") <= 80)))
);


ALTER TABLE "public"."google_ads_geo_exclusion_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."google_ads_geo_exclusion_settings" IS 'Opt-in per-campaign city allowlist processed by a server-side queue and scheduled worker; processing does not depend on the dashboard being open.';



CREATE TABLE IF NOT EXISTS "public"."google_ads_ip_exclusion_audit" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "customer_id" "text" NOT NULL,
    "scope_type" "text" NOT NULL,
    "campaign_id" "text",
    "campaign_name" "text",
    "ip_address" "inet" NOT NULL,
    "reason" "text",
    "actor_user_id" "uuid",
    "google_resource_name" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "action_type" "text" DEFAULT 'EXCLUDE'::"text" NOT NULL,
    CONSTRAINT "google_ads_ip_audit_scope_consistency" CHECK (((("scope_type" = 'ACCOUNT'::"text") AND ("campaign_id" IS NULL)) OR (("scope_type" = 'CAMPAIGN'::"text") AND ("campaign_id" IS NOT NULL)))),
    CONSTRAINT "google_ads_ip_exclusion_audit_action_type_check" CHECK (("action_type" = ANY (ARRAY['EXCLUDE'::"text", 'REMOVE'::"text"]))),
    CONSTRAINT "google_ads_ip_exclusion_audit_customer_id_check" CHECK (("customer_id" ~ '^[0-9]{10}$'::"text")),
    CONSTRAINT "google_ads_ip_exclusion_audit_scope_type_check" CHECK (("scope_type" = ANY (ARRAY['ACCOUNT'::"text", 'CAMPAIGN'::"text"])))
);


ALTER TABLE "public"."google_ads_ip_exclusion_audit" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."google_ads_oauth_connections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "google_email" "text",
    "refresh_token_secret_id" "uuid",
    "granted_scopes" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "connection_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "workspace_id" "uuid",
    CONSTRAINT "google_ads_oauth_connections_connection_status_check" CHECK (("connection_status" = ANY (ARRAY['pending'::"text", 'connected'::"text", 'revoked'::"text", 'error'::"text"])))
);


ALTER TABLE "public"."google_ads_oauth_connections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."google_ads_oauth_states" (
    "state" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "used_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "workspace_id" "uuid",
    "site_id" "uuid"
);


ALTER TABLE "public"."google_ads_oauth_states" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."visit_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "client_event_id" "uuid" NOT NULL,
    "visitor_id" "text" NOT NULL,
    "session_id" "text" NOT NULL,
    "ip_address" "inet",
    "event_name" "text" NOT NULL,
    "page_path" "text" DEFAULT '/'::"text" NOT NULL,
    "target_type" "text",
    "target_path" "text",
    "scroll_percent" smallint,
    "engagement_ms" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "site_id" "uuid",
    "target_label" "text",
    "target_key" "text",
    CONSTRAINT "visit_events_engagement_ms_check" CHECK ((("engagement_ms" IS NULL) OR (("engagement_ms" >= 0) AND ("engagement_ms" <= 3600000)))),
    CONSTRAINT "visit_events_event_name_check" CHECK (("event_name" = ANY (ARRAY['page_view'::"text", 'phone_click'::"text", 'whatsapp_click'::"text", 'section_navigation'::"text", 'internal_link_click'::"text", 'external_link_click'::"text", 'lead_form_submit_attempt'::"text", 'lead_form_response_received'::"text", 'scroll_depth'::"text", 'page_engagement'::"text", 'button_click'::"text"]))),
    CONSTRAINT "visit_events_scroll_percent_check" CHECK ((("scroll_percent" IS NULL) OR ("scroll_percent" = ANY (ARRAY[25, 50, 75, 90, 100])))),
    CONSTRAINT "visit_events_target_type_check" CHECK ((("target_type" IS NULL) OR ("target_type" = ANY (ARRAY['phone'::"text", 'whatsapp'::"text", 'section'::"text", 'internal'::"text", 'external'::"text", 'form'::"text", 'button'::"text"]))))
);


ALTER TABLE "public"."visit_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."visits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "visitor_id" "text" NOT NULL,
    "session_id" "text" NOT NULL,
    "ip_address" "inet",
    "country" "text",
    "city" "text",
    "device_type" "text",
    "operating_system" "text",
    "browser" "text",
    "page_url" "text",
    "referrer" "text",
    "utm_source" "text",
    "utm_medium" "text",
    "utm_campaign" "text",
    "utm_term" "text",
    "utm_content" "text",
    "gclid" "text",
    "gbraid" "text",
    "wbraid" "text",
    "is_bot" boolean DEFAULT false NOT NULL,
    "risk_score" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "country_code" "text",
    "region" "text",
    "isp" "text",
    "timezone" "text",
    "traffic_source" "text",
    "ad_source" "text",
    "landing_path" "text",
    "campaign_id" "text",
    "ad_group_id" "text",
    "ad_keyword" "text",
    "ad_match_type" "text",
    "ad_creative_id" "text",
    "ad_device" "text",
    "ad_network" "text",
    "ad_placement" "text",
    "ad_target_id" "text",
    "ad_feed_item_id" "text",
    "ad_extension_id" "text",
    "search_term_match_type" "text",
    "site_id" "uuid",
    "client_visit_id" "uuid",
    CONSTRAINT "visits_risk_score_check" CHECK ((("risk_score" >= 0) AND ("risk_score" <= 100)))
);


ALTER TABLE "public"."visits" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."ip_activity_summary" WITH ("security_invoker"='true') AS
 WITH "visit_ip" AS (
         SELECT "v_1"."ip_address",
            "count"(*) AS "visit_count",
            "count"(DISTINCT "v_1"."visitor_id") AS "visitor_count",
            "count"(DISTINCT "v_1"."session_id") AS "session_count",
            "count"(*) FILTER (WHERE ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL))) AS "ad_visit_count",
            "array_remove"("array_agg"(DISTINCT "v_1"."country"), NULL::"text") AS "countries",
            "array_remove"("array_agg"(DISTINCT "v_1"."city"), NULL::"text") AS "cities",
            "max"("v_1"."created_at") AS "last_seen_at"
           FROM "public"."visits" "v_1"
          WHERE ("v_1"."ip_address" IS NOT NULL)
          GROUP BY "v_1"."ip_address"
        ), "event_ip" AS (
         SELECT "e_1"."ip_address",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_click_count"
           FROM "public"."visit_events" "e_1"
          WHERE ("e_1"."ip_address" IS NOT NULL)
          GROUP BY "e_1"."ip_address"
        )
 SELECT ("v"."ip_address")::"text" AS "ip_address",
    "v"."visit_count",
    "v"."visitor_count",
    "v"."session_count",
    "v"."ad_visit_count",
    COALESCE("e"."phone_click_count", (0)::bigint) AS "phone_click_count",
    COALESCE("e"."whatsapp_click_count", (0)::bigint) AS "whatsapp_click_count",
    "v"."countries",
    "v"."cities",
    "v"."last_seen_at",
        CASE
            WHEN (("v"."ad_visit_count" >= 5) AND ("v"."visitor_count" <= 2)) THEN true
            ELSE false
        END AS "needs_manual_review"
   FROM ("visit_ip" "v"
     LEFT JOIN "event_ip" "e" USING ("ip_address"));


ALTER VIEW "public"."ip_activity_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ip_geo_cache" (
    "ip_address" "inet" NOT NULL,
    "country" "text",
    "country_code" "text",
    "region" "text",
    "city" "text",
    "isp" "text",
    "timezone" "text",
    "provider" "text" DEFAULT 'ipwho.is'::"text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."ip_geo_cache" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."landing_page_submissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "page_id" "uuid" NOT NULL,
    "crm_lead_id" "uuid",
    "request_hash" "text" NOT NULL,
    "consent_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "consent_text_version" "text" DEFAULT 'v1'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "landing_page_submissions_request_hash_check" CHECK (("request_hash" ~ '^[a-f0-9]{64}$'::"text"))
);


ALTER TABLE "public"."landing_page_submissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."landing_pages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "slug" "text" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "business_name" "text" NOT NULL,
    "page_title" "text" NOT NULL,
    "service_type" "text" DEFAULT 'general'::"text" NOT NULL,
    "phone" "text" NOT NULL,
    "whatsapp" "text" NOT NULL,
    "city" "text" NOT NULL,
    "service_areas" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "services" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "hero_title" "text" NOT NULL,
    "hero_subtitle" "text" NOT NULL,
    "about_text" "text" NOT NULL,
    "benefits" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "hero_image_url" "text" NOT NULL,
    "image_credit" "text",
    "image_preset" "text" DEFAULT 'leak'::"text" NOT NULL,
    "custom_image_url" "text",
    "campaign_id" "text",
    "campaign_name" "text",
    "seo_title" "text",
    "seo_description" "text",
    "template_version" "text" DEFAULT 'service-v1'::"text" NOT NULL,
    "published_at" timestamp with time zone,
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "updated_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "template_key" "text" DEFAULT 'premium_service'::"text" NOT NULL,
    "section_order" "jsonb" DEFAULT '["hero", "trust", "about", "services", "symptoms", "benefits", "mid_cta", "process", "gallery", "seo", "faq", "contact"]'::"jsonb" NOT NULL,
    CONSTRAINT "landing_pages_image_https" CHECK ((("hero_image_url" ~ '^https://'::"text") AND (("custom_image_url" IS NULL) OR ("custom_image_url" ~ '^https://'::"text")))),
    CONSTRAINT "landing_pages_image_preset_check" CHECK (("image_preset" = ANY (ARRAY['leak'::"text", 'roof'::"text", 'tank'::"text", 'plumbing'::"text"]))),
    CONSTRAINT "landing_pages_phone_length" CHECK ((("phone" ~ '^\+[0-9][0-9\s().-]{7,18}$'::"text") AND (("length"("regexp_replace"("phone", '[^0-9]'::"text", ''::"text", 'g'::"text")) >= 8) AND ("length"("regexp_replace"("phone", '[^0-9]'::"text", ''::"text", 'g'::"text")) <= 16)))),
    CONSTRAINT "landing_pages_section_order_array_check" CHECK (
CASE
    WHEN ("jsonb_typeof"("section_order") = 'array'::"text") THEN (("jsonb_array_length"("section_order") >= 1) AND ("jsonb_array_length"("section_order") <= 12))
    ELSE false
END),
    CONSTRAINT "landing_pages_service_type_check" CHECK (("service_type" = ANY (ARRAY['leak'::"text", 'roof'::"text", 'tank'::"text", 'foam'::"text", 'plumbing'::"text", 'general'::"text"]))),
    CONSTRAINT "landing_pages_slug_format" CHECK (("slug" ~ '^[a-z0-9][a-z0-9-]{1,70}$'::"text")),
    CONSTRAINT "landing_pages_slug_reserved" CHECK (("slug" <> ALL (ARRAY['assets'::"text", 'nexora'::"text", 'api'::"text", 'wp-admin'::"text", 'wp-content'::"text", 'wp-includes'::"text", 'privacy-policy'::"text", 'portal'::"text", 'dashboard'::"text", 'login'::"text", 'admin'::"text"]))),
    CONSTRAINT "landing_pages_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text", 'archived'::"text"]))),
    CONSTRAINT "landing_pages_template_key_check" CHECK (("template_key" = ANY (ARRAY['nexora_signature'::"text", 'premium_service'::"text", 'gallery_focus'::"text", 'trust_first'::"text", 'editorial'::"text", 'local_expert'::"text", 'conversion_focus'::"text", 'clean_modern'::"text"]))),
    CONSTRAINT "landing_pages_whatsapp_length" CHECK ((("whatsapp" ~ '^\+[0-9][0-9\s().-]{7,18}$'::"text") AND (("length"("regexp_replace"("whatsapp", '[^0-9]'::"text", ''::"text", 'g'::"text")) >= 8) AND ("length"("regexp_replace"("whatsapp", '[^0-9]'::"text", ''::"text", 'g'::"text")) <= 16))))
);


ALTER TABLE "public"."landing_pages" OWNER TO "postgres";


COMMENT ON COLUMN "public"."landing_pages"."template_key" IS 'NEXORA Landing Builder template variant.';



COMMENT ON COLUMN "public"."landing_pages"."section_order" IS 'Ordered public-page section keys chosen by the site editor.';



COMMENT ON CONSTRAINT "landing_pages_template_key_check" ON "public"."landing_pages" IS 'NEXORA landing page templates: nexora_signature, premium_service, gallery_focus, trust_first, editorial, local_expert, conversion_focus, clean_modern';



CREATE OR REPLACE VIEW "public"."nexora_ip_activity_summary_by_site" WITH ("security_invoker"='true') AS
 WITH "visit_ip" AS (
         SELECT "v_1"."site_id",
            "v_1"."ip_address",
            "count"(*) AS "visit_count",
            "count"(DISTINCT "v_1"."visitor_id") AS "visitor_count",
            "count"(DISTINCT "v_1"."session_id") AS "session_count",
            "count"(*) FILTER (WHERE ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL))) AS "ad_visit_count",
            "array_remove"("array_agg"(DISTINCT "v_1"."country"), NULL::"text") AS "countries",
            "array_remove"("array_agg"(DISTINCT "v_1"."city"), NULL::"text") AS "cities",
            "max"("v_1"."created_at") AS "last_seen_at"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."ip_address" IS NOT NULL))
          GROUP BY "v_1"."site_id", "v_1"."ip_address"
        ), "event_ip" AS (
         SELECT "e_1"."site_id",
            "e_1"."ip_address",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_click_count"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."site_id" IS NOT NULL) AND ("e_1"."ip_address" IS NOT NULL))
          GROUP BY "e_1"."site_id", "e_1"."ip_address"
        )
 SELECT "v"."site_id",
    ("v"."ip_address")::"text" AS "ip_address",
    "v"."visit_count",
    "v"."visitor_count",
    "v"."session_count",
    "v"."ad_visit_count",
    COALESCE("e"."phone_click_count", (0)::bigint) AS "phone_click_count",
    COALESCE("e"."whatsapp_click_count", (0)::bigint) AS "whatsapp_click_count",
    "v"."countries",
    "v"."cities",
    "v"."last_seen_at",
    (("v"."ad_visit_count" >= 5) AND ("v"."visitor_count" <= 2)) AS "needs_manual_review"
   FROM ("visit_ip" "v"
     LEFT JOIN "event_ip" "e" USING ("site_id", "ip_address"));


ALTER VIEW "public"."nexora_ip_activity_summary_by_site" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_ip_activity_summary_by_site_v2" WITH ("security_invoker"='true') AS
 WITH "visit_ip" AS (
         SELECT "v_1"."site_id",
            "v_1"."ip_address",
            "count"(*) AS "visit_count",
            "count"(DISTINCT "v_1"."visitor_id") AS "visitor_count",
            "count"(DISTINCT "v_1"."session_id") AS "session_count",
            "count"(*) FILTER (WHERE ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL))) AS "ad_visit_count",
            "array_remove"("array_agg"(DISTINCT "v_1"."country"), NULL::"text") AS "countries",
            "array_remove"("array_agg"(DISTINCT "v_1"."city"), NULL::"text") AS "cities",
            "max"("v_1"."created_at") AS "last_seen_at"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."ip_address" IS NOT NULL))
          GROUP BY "v_1"."site_id", "v_1"."ip_address"
        ), "event_ip" AS (
         SELECT "e_1"."site_id",
            "e_1"."ip_address",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_click_count"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."site_id" IS NOT NULL) AND ("e_1"."ip_address" IS NOT NULL))
          GROUP BY "e_1"."site_id", "e_1"."ip_address"
        )
 SELECT "v"."site_id",
    ("v"."ip_address")::"text" AS "ip_address",
    "v"."visit_count",
    "v"."visitor_count",
    "v"."session_count",
    "v"."ad_visit_count",
    COALESCE("e"."phone_click_count", (0)::bigint) AS "phone_click_count",
    COALESCE("e"."whatsapp_click_count", (0)::bigint) AS "whatsapp_click_count",
    "v"."countries",
    "v"."cities",
    "v"."last_seen_at",
    (("v"."ad_visit_count" >= 5) AND ("v"."visitor_count" <= 2)) AS "needs_manual_review"
   FROM ("visit_ip" "v"
     LEFT JOIN "event_ip" "e" ON ((("e"."site_id" = "v"."site_id") AND ("e"."ip_address" = "v"."ip_address"))));


ALTER VIEW "public"."nexora_ip_activity_summary_by_site_v2" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_session_activity_summary_by_site" WITH ("security_invoker"='true') AS
 WITH "visit_rollup" AS (
         SELECT "v_1"."site_id",
            "v_1"."visitor_id",
            "v_1"."session_id",
            "min"("v_1"."created_at") AS "first_visit_at",
            "max"("v_1"."created_at") AS "last_visit_at",
            "count"(*) AS "visits_count",
            "string_agg"(DISTINCT NULLIF("v_1"."traffic_source", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."traffic_source", ''::"text")) AS "source_labels",
            "string_agg"(DISTINCT NULLIF("v_1"."campaign_id", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."campaign_id", ''::"text")) AS "campaign_ids",
            "string_agg"(DISTINCT NULLIF("v_1"."ad_keyword", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."ad_keyword", ''::"text")) AS "keyword_terms",
            "string_agg"(DISTINCT NULLIF(("v_1"."ip_address")::"text", ''::"text"), ', '::"text" ORDER BY NULLIF(("v_1"."ip_address")::"text", ''::"text")) AS "ip_addresses",
            "string_agg"(DISTINCT NULLIF("v_1"."device_type", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."device_type", ''::"text")) AS "device_types",
            "string_agg"(DISTINCT NULLIF("v_1"."country", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."country", ''::"text")) AS "countries",
            "string_agg"(DISTINCT NULLIF("v_1"."city", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."city", ''::"text")) AS "cities"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."visitor_id" IS NOT NULL) AND ("v_1"."session_id" IS NOT NULL))
          GROUP BY "v_1"."site_id", "v_1"."visitor_id", "v_1"."session_id"
        ), "event_rollup" AS (
         SELECT "e_1"."site_id",
            "e_1"."visitor_id",
            "e_1"."session_id",
            "min"("e_1"."created_at") AS "first_event_at",
            "max"("e_1"."created_at") AS "last_event_at",
            "count"(*) AS "events_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'page_view'::"text")) AS "page_views",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_clicks",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_clicks",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'lead_form_submit_attempt'::"text")) AS "form_attempts",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'button_click'::"text")) AS "button_clicks",
            COALESCE("sum"(COALESCE("e_1"."engagement_ms", 0)) FILTER (WHERE ("e_1"."event_name" = 'page_engagement'::"text")), (0)::bigint) AS "engagement_ms",
            "string_agg"(DISTINCT COALESCE(NULLIF("e_1"."target_label", ''::"text"), NULLIF("e_1"."target_key", ''::"text")), '، '::"text" ORDER BY COALESCE(NULLIF("e_1"."target_label", ''::"text"), NULLIF("e_1"."target_key", ''::"text"))) AS "clicked_targets"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."site_id" IS NOT NULL) AND ("e_1"."visitor_id" IS NOT NULL) AND ("e_1"."session_id" IS NOT NULL))
          GROUP BY "e_1"."site_id", "e_1"."visitor_id", "e_1"."session_id"
        )
 SELECT COALESCE("v"."site_id", "e"."site_id") AS "site_id",
    COALESCE("v"."visitor_id", "e"."visitor_id") AS "visitor_id",
    COALESCE("v"."session_id", "e"."session_id") AS "session_id",
    LEAST("v"."first_visit_at", "e"."first_event_at") AS "session_started_at",
    GREATEST("v"."last_visit_at", "e"."last_event_at") AS "last_activity_at",
    GREATEST((0)::bigint, ("floor"(EXTRACT("epoch" FROM (GREATEST("v"."last_visit_at", "e"."last_event_at") - LEAST("v"."first_visit_at", "e"."first_event_at")))))::bigint) AS "observed_span_seconds",
    ("round"(((COALESCE("e"."engagement_ms", (0)::bigint))::numeric / 1000.0)))::bigint AS "engaged_seconds",
    COALESCE("v"."visits_count", (0)::bigint) AS "visits_count",
    COALESCE("e"."page_views", (0)::bigint) AS "page_views",
    COALESCE("e"."events_count", (0)::bigint) AS "events_count",
    COALESCE("e"."phone_clicks", (0)::bigint) AS "phone_clicks",
    COALESCE("e"."whatsapp_clicks", (0)::bigint) AS "whatsapp_clicks",
    COALESCE("e"."form_attempts", (0)::bigint) AS "form_attempts",
    COALESCE("e"."button_clicks", (0)::bigint) AS "button_clicks",
    "v"."source_labels",
    "v"."campaign_ids",
    "v"."keyword_terms",
    "v"."ip_addresses",
    "v"."device_types",
    "v"."countries",
    "v"."cities",
    "e"."clicked_targets"
   FROM ("visit_rollup" "v"
     FULL JOIN "event_rollup" "e" USING ("site_id", "visitor_id", "session_id"));


ALTER VIEW "public"."nexora_session_activity_summary_by_site" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_session_activity_summary_by_site_v2" WITH ("security_invoker"='true') AS
 WITH "visit_rollup" AS (
         SELECT "v"."site_id",
            "v"."visitor_id",
            "v"."session_id",
            "min"("v"."created_at") AS "first_visit_at",
            "max"("v"."created_at") AS "last_visit_at",
            "count"(*) AS "visits_count",
            "string_agg"(DISTINCT NULLIF("v"."traffic_source", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."traffic_source", ''::"text")) AS "source_labels",
            "string_agg"(DISTINCT NULLIF("v"."campaign_id", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."campaign_id", ''::"text")) AS "campaign_ids",
            "string_agg"(DISTINCT NULLIF("v"."ad_keyword", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."ad_keyword", ''::"text")) AS "keyword_terms",
            "string_agg"(DISTINCT NULLIF(("v"."ip_address")::"text", ''::"text"), ', '::"text" ORDER BY NULLIF(("v"."ip_address")::"text", ''::"text")) AS "ip_addresses",
            "string_agg"(DISTINCT NULLIF("v"."device_type", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."device_type", ''::"text")) AS "device_types",
            "string_agg"(DISTINCT NULLIF("v"."country", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."country", ''::"text")) AS "countries",
            "string_agg"(DISTINCT NULLIF("v"."city", ''::"text"), ', '::"text" ORDER BY NULLIF("v"."city", ''::"text")) AS "cities"
           FROM "public"."visits" "v"
          WHERE (("v"."site_id" IS NOT NULL) AND ("v"."visitor_id" IS NOT NULL) AND ("v"."session_id" IS NOT NULL))
          GROUP BY "v"."site_id", "v"."visitor_id", "v"."session_id"
        ), "event_rollup" AS (
         SELECT "e"."site_id",
            "e"."visitor_id",
            "e"."session_id",
            "min"("e"."created_at") AS "first_event_at",
            "max"("e"."created_at") AS "last_event_at",
            "count"(*) AS "events_count",
            "count"(*) FILTER (WHERE ("e"."event_name" = 'page_view'::"text")) AS "page_views",
            "count"(*) FILTER (WHERE ("e"."event_name" = 'phone_click'::"text")) AS "phone_clicks",
            "count"(*) FILTER (WHERE ("e"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_clicks",
            "count"(*) FILTER (WHERE ("e"."event_name" = 'lead_form_submit_attempt'::"text")) AS "form_attempts",
            "count"(*) FILTER (WHERE ("e"."event_name" = 'button_click'::"text")) AS "button_clicks",
            COALESCE("sum"(COALESCE("e"."engagement_ms", 0)) FILTER (WHERE ("e"."event_name" = 'page_engagement'::"text")), (0)::bigint) AS "engagement_ms",
            "string_agg"(DISTINCT COALESCE(NULLIF("e"."target_label", ''::"text"), NULLIF("e"."target_key", ''::"text")), '، '::"text" ORDER BY COALESCE(NULLIF("e"."target_label", ''::"text"), NULLIF("e"."target_key", ''::"text"))) AS "clicked_targets"
           FROM "public"."visit_events" "e"
          WHERE (("e"."site_id" IS NOT NULL) AND ("e"."visitor_id" IS NOT NULL) AND ("e"."session_id" IS NOT NULL))
          GROUP BY "e"."site_id", "e"."visitor_id", "e"."session_id"
        ), "combined" AS (
         SELECT COALESCE("v"."site_id", "e"."site_id") AS "site_id",
            COALESCE("v"."visitor_id", "e"."visitor_id") AS "visitor_id",
            COALESCE("v"."session_id", "e"."session_id") AS "session_id",
            "v"."first_visit_at",
            "v"."last_visit_at",
            "v"."visits_count",
            "v"."source_labels",
            "v"."campaign_ids",
            "v"."keyword_terms",
            "v"."ip_addresses",
            "v"."device_types",
            "v"."countries",
            "v"."cities",
            "e"."first_event_at",
            "e"."last_event_at",
            "e"."events_count",
            "e"."page_views",
            "e"."phone_clicks",
            "e"."whatsapp_clicks",
            "e"."form_attempts",
            "e"."button_clicks",
            "e"."engagement_ms",
            "e"."clicked_targets"
           FROM ("visit_rollup" "v"
             FULL JOIN "event_rollup" "e" ON ((("e"."site_id" = "v"."site_id") AND ("e"."visitor_id" = "v"."visitor_id") AND ("e"."session_id" = "v"."session_id"))))
        )
 SELECT "site_id",
    "visitor_id",
    "session_id",
    LEAST("first_visit_at", "first_event_at") AS "session_started_at",
    GREATEST("last_visit_at", "last_event_at") AS "last_activity_at",
    (GREATEST((0)::numeric, "floor"(EXTRACT("epoch" FROM (GREATEST("last_visit_at", "last_event_at") - LEAST("first_visit_at", "first_event_at"))))))::bigint AS "observed_span_seconds",
    ("round"(((COALESCE("engagement_ms", (0)::bigint))::numeric / 1000.0)))::bigint AS "engaged_seconds",
    COALESCE("visits_count", (0)::bigint) AS "visits_count",
    COALESCE("page_views", (0)::bigint) AS "page_views",
    COALESCE("events_count", (0)::bigint) AS "events_count",
    COALESCE("phone_clicks", (0)::bigint) AS "phone_clicks",
    COALESCE("whatsapp_clicks", (0)::bigint) AS "whatsapp_clicks",
    COALESCE("form_attempts", (0)::bigint) AS "form_attempts",
    COALESCE("button_clicks", (0)::bigint) AS "button_clicks",
    "source_labels",
    "campaign_ids",
    "keyword_terms",
    "ip_addresses",
    "device_types",
    "countries",
    "cities",
    "clicked_targets"
   FROM "combined";


ALTER VIEW "public"."nexora_session_activity_summary_by_site_v2" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_visitor_activity_timeline_by_site" WITH ("security_invoker"='true') AS
 SELECT "v"."site_id",
    ("v"."id")::"text" AS "activity_id",
    "v"."visitor_id",
    "v"."session_id",
    "v"."created_at",
    'visit'::"text" AS "activity_type",
    'page_visit'::"text" AS "event_name",
    ("v"."ip_address")::"text" AS "ip_address",
    COALESCE(NULLIF("regexp_replace"("v"."page_url", '^https?://[^/]+'::"text", ''::"text"), ''::"text"), '/'::"text") AS "page_path",
    NULL::"text" AS "target_type",
    NULL::"text" AS "target_path",
    "jsonb_build_object"('device_type', "v"."device_type", 'operating_system', "v"."operating_system", 'browser', "v"."browser", 'country', "v"."country", 'city', "v"."city", 'isp', "v"."isp", 'traffic_source', "v"."traffic_source", 'campaign_id', "v"."campaign_id", 'ad_group_id', "v"."ad_group_id", 'ad_keyword', "v"."ad_keyword", 'ad_match_type', "v"."ad_match_type", 'ad_creative_id', "v"."ad_creative_id", 'has_gclid', (COALESCE("v"."gclid", ''::"text") <> ''::"text"), 'has_gbraid', (COALESCE("v"."gbraid", ''::"text") <> ''::"text"), 'has_wbraid', (COALESCE("v"."wbraid", ''::"text") <> ''::"text")) AS "details"
   FROM "public"."visits" "v"
  WHERE ("v"."site_id" IS NOT NULL)
UNION ALL
 SELECT "e"."site_id",
    ("e"."id")::"text" AS "activity_id",
    "e"."visitor_id",
    "e"."session_id",
    "e"."created_at",
    'event'::"text" AS "activity_type",
    "e"."event_name",
    ("e"."ip_address")::"text" AS "ip_address",
    "e"."page_path",
    "e"."target_type",
    "e"."target_path",
    "jsonb_build_object"('scroll_percent', "e"."scroll_percent", 'engagement_ms', "e"."engagement_ms", 'target_label', "e"."target_label", 'target_key', "e"."target_key") AS "details"
   FROM "public"."visit_events" "e"
  WHERE ("e"."site_id" IS NOT NULL);


ALTER VIEW "public"."nexora_visitor_activity_timeline_by_site" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_visitor_activity_timeline_by_site_v2" WITH ("security_invoker"='true') AS
 SELECT "v"."site_id",
    ("v"."id")::"text" AS "activity_id",
    "v"."visitor_id",
    "v"."session_id",
    "v"."created_at",
    'visit'::"text" AS "activity_type",
    'page_visit'::"text" AS "event_name",
    ("v"."ip_address")::"text" AS "ip_address",
    COALESCE(NULLIF("regexp_replace"("v"."page_url", '^https?://[^/]+'::"text", ''::"text"), ''::"text"), '/'::"text") AS "page_path",
    NULL::"text" AS "target_type",
    NULL::"text" AS "target_path",
    NULL::"text" AS "target_label",
    NULL::"text" AS "target_key",
    NULL::integer AS "engagement_ms",
    "jsonb_build_object"('device_type', "v"."device_type", 'operating_system', "v"."operating_system", 'browser', "v"."browser", 'country', "v"."country", 'city', "v"."city", 'isp', "v"."isp", 'traffic_source', "v"."traffic_source", 'campaign_id', "v"."campaign_id", 'ad_group_id', "v"."ad_group_id", 'ad_keyword', "v"."ad_keyword", 'ad_match_type', "v"."ad_match_type", 'ad_creative_id', "v"."ad_creative_id") AS "details"
   FROM "public"."visits" "v"
  WHERE ("v"."site_id" IS NOT NULL)
UNION ALL
 SELECT "e"."site_id",
    ("e"."id")::"text" AS "activity_id",
    "e"."visitor_id",
    "e"."session_id",
    "e"."created_at",
    'event'::"text" AS "activity_type",
    "e"."event_name",
    ("e"."ip_address")::"text" AS "ip_address",
    "e"."page_path",
    "e"."target_type",
    "e"."target_path",
    "e"."target_label",
    "e"."target_key",
    "e"."engagement_ms",
    "jsonb_build_object"('scroll_percent', "e"."scroll_percent", 'engagement_ms', "e"."engagement_ms", 'target_label', "e"."target_label", 'target_key', "e"."target_key") AS "details"
   FROM "public"."visit_events" "e"
  WHERE ("e"."site_id" IS NOT NULL);


ALTER VIEW "public"."nexora_visitor_activity_timeline_by_site_v2" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."visitor_presence" (
    "visitor_id" "text" NOT NULL,
    "session_id" "text" NOT NULL,
    "ip_address" "inet",
    "page_path" "text" DEFAULT '/'::"text" NOT NULL,
    "device_type" "text",
    "operating_system" "text",
    "browser" "text",
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "site_id" "uuid"
);


ALTER TABLE "public"."visitor_presence" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_visitor_profiles_by_site" WITH ("security_invoker"='true') AS
 WITH "visit_rollup" AS (
         SELECT "v_1"."site_id",
            "v_1"."visitor_id",
            "count"(*) AS "visit_count",
            "count"(DISTINCT "v_1"."session_id") AS "session_count",
            "min"("v_1"."created_at") AS "first_visit_at",
            "max"("v_1"."created_at") AS "last_visit_at",
            "array_remove"("array_agg"(DISTINCT ("v_1"."ip_address")::"text"), NULL::"text") AS "ip_addresses",
            "array_remove"("array_agg"(DISTINCT "v_1"."device_type"), NULL::"text") AS "device_types",
            "array_remove"("array_agg"(DISTINCT "v_1"."operating_system"), NULL::"text") AS "operating_systems",
            "array_remove"("array_agg"(DISTINCT "v_1"."browser"), NULL::"text") AS "browsers",
            "array_remove"("array_agg"(DISTINCT "v_1"."country"), NULL::"text") AS "countries",
            "array_remove"("array_agg"(DISTINCT "v_1"."city"), NULL::"text") AS "cities",
            "array_remove"("array_agg"(DISTINCT "v_1"."isp"), NULL::"text") AS "isps",
            "array_remove"("array_agg"(DISTINCT "v_1"."campaign_id"), NULL::"text") AS "campaign_ids",
            "array_remove"("array_agg"(DISTINCT "v_1"."ad_keyword"), NULL::"text") AS "ad_keywords",
            "array_remove"("array_agg"(DISTINCT "v_1"."traffic_source"), NULL::"text") AS "traffic_sources",
            "array_remove"("array_agg"(DISTINCT "v_1"."ad_source"), NULL::"text") AS "ad_sources",
            "count"(*) FILTER (WHERE ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL))) AS "ad_click_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'google_referral'::"text")) AS "google_referrer_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'direct_or_unknown'::"text")) AS "direct_or_unknown_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'referral'::"text")) AS "referral_visits",
            "max"("v_1"."risk_score") AS "max_recorded_risk_score"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."visitor_id" IS NOT NULL))
          GROUP BY "v_1"."site_id", "v_1"."visitor_id"
        ), "event_rollup" AS (
         SELECT "e_1"."site_id",
            "e_1"."visitor_id",
            "count"(*) AS "event_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'lead_form_submit_attempt'::"text")) AS "lead_form_attempt_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'scroll_depth'::"text")) AS "scroll_event_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'page_engagement'::"text")) AS "engagement_event_count",
            COALESCE("sum"("e_1"."engagement_ms"), (0)::bigint) AS "total_engagement_ms",
            "max"("e_1"."created_at") AS "last_event_at"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."site_id" IS NOT NULL) AND ("e_1"."visitor_id" IS NOT NULL))
          GROUP BY "e_1"."site_id", "e_1"."visitor_id"
        ), "presence_rollup" AS (
         SELECT "p_1"."site_id",
            "p_1"."visitor_id",
            ("count"(DISTINCT "p_1"."session_id") FILTER (WHERE ("p_1"."last_seen_at" >= ("now"() - '00:02:00'::interval))))::integer AS "active_session_count",
            "max"("p_1"."last_seen_at") AS "last_presence_at"
           FROM "public"."visitor_presence" "p_1"
          WHERE (("p_1"."site_id" IS NOT NULL) AND ("p_1"."visitor_id" IS NOT NULL))
          GROUP BY "p_1"."site_id", "p_1"."visitor_id"
        ), "risk_visit_24h" AS (
         SELECT "v_1"."site_id",
            "v_1"."visitor_id",
            ("count"(*) FILTER (WHERE ("v_1"."created_at" >= ("now"() - '24:00:00'::interval))))::integer AS "visits_24h",
            ("count"(*) FILTER (WHERE (("v_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL)))))::integer AS "ad_visits_24h"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."visitor_id" IS NOT NULL))
          GROUP BY "v_1"."site_id", "v_1"."visitor_id"
        ), "risk_event_24h" AS (
         SELECT "e_1"."site_id",
            "e_1"."visitor_id",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ("e_1"."event_name" = 'scroll_depth'::"text"))))::integer AS "scroll_events_24h",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ("e_1"."event_name" = 'page_engagement'::"text"))))::integer AS "engagement_events_24h",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '00:10:00'::interval)) AND ("e_1"."event_name" = ANY (ARRAY['phone_click'::"text", 'whatsapp_click'::"text"])))))::integer AS "contact_clicks_10m"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."site_id" IS NOT NULL) AND ("e_1"."visitor_id" IS NOT NULL))
          GROUP BY "e_1"."site_id", "e_1"."visitor_id"
        ), "repeated_click_ids" AS (
         SELECT "x"."site_id",
            "x"."visitor_id",
            ("sum"(("x"."click_sessions" - 1)))::integer AS "repeated_click_id_count"
           FROM ( SELECT "v_1"."site_id",
                    "v_1"."visitor_id",
                    COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) AS "click_id",
                    ("count"(DISTINCT "v_1"."session_id"))::integer AS "click_sessions"
                   FROM "public"."visits" "v_1"
                  WHERE (("v_1"."site_id" IS NOT NULL) AND ("v_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND (COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL))
                  GROUP BY "v_1"."site_id", "v_1"."visitor_id", COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text"))
                 HAVING ("count"(DISTINCT "v_1"."session_id") > 1)) "x"
          GROUP BY "x"."site_id", "x"."visitor_id"
        ), "risk_values" AS (
         SELECT "v_1"."site_id",
            "v_1"."visitor_id",
            COALESCE("rv"."visits_24h", 0) AS "visits_24h",
            COALESCE("rv"."ad_visits_24h", 0) AS "ad_visits_24h",
            COALESCE("re"."scroll_events_24h", 0) AS "scroll_events_24h",
            COALESCE("re"."engagement_events_24h", 0) AS "engagement_events_24h",
            COALESCE("re"."contact_clicks_10m", 0) AS "contact_clicks_10m",
            COALESCE("rc"."repeated_click_id_count", 0) AS "repeated_click_id_count"
           FROM ((("visit_rollup" "v_1"
             LEFT JOIN "risk_visit_24h" "rv" USING ("site_id", "visitor_id"))
             LEFT JOIN "risk_event_24h" "re" USING ("site_id", "visitor_id"))
             LEFT JOIN "repeated_click_ids" "rc" USING ("site_id", "visitor_id"))
        ), "risk_summary" AS (
         SELECT "r_1"."site_id",
            "r_1"."visitor_id",
            "r_1"."visits_24h",
            "r_1"."ad_visits_24h",
            "r_1"."scroll_events_24h",
            "r_1"."engagement_events_24h",
            "r_1"."contact_clicks_10m",
            "r_1"."repeated_click_id_count",
            LEAST(100, ((((
                CASE
                    WHEN ("r_1"."visits_24h" >= 10) THEN 20
                    ELSE 0
                END +
                CASE
                    WHEN ("r_1"."ad_visits_24h" >= 5) THEN 20
                    ELSE 0
                END) +
                CASE
                    WHEN ("r_1"."repeated_click_id_count" >= 1) THEN 15
                    ELSE 0
                END) +
                CASE
                    WHEN (("r_1"."ad_visits_24h" >= 3) AND ("r_1"."engagement_events_24h" = 0) AND ("r_1"."scroll_events_24h" = 0)) THEN 15
                    ELSE 0
                END) +
                CASE
                    WHEN ("r_1"."contact_clicks_10m" >= 5) THEN 10
                    ELSE 0
                END)) AS "risk_score",
            "array_remove"(ARRAY[
                CASE
                    WHEN ("r_1"."visits_24h" >= 10) THEN 'عدد زيارات مرتفع خلال 24 ساعة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."ad_visits_24h" >= 5) THEN 'زيارات متعددة بمعرفات إعلانية خلال 24 ساعة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."repeated_click_id_count" >= 1) THEN 'تكرار معرّف نقرة إعلانية عبر جلسات مختلفة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN (("r_1"."ad_visits_24h" >= 3) AND ("r_1"."engagement_events_24h" = 0) AND ("r_1"."scroll_events_24h" = 0)) THEN 'زيارات إعلانية دون أحداث تفاعل مسجلة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."contact_clicks_10m" >= 5) THEN 'ضغطات اتصال/واتساب كثيرة خلال 10 دقائق'::"text"
                    ELSE NULL::"text"
                END], NULL::"text") AS "risk_reasons"
           FROM "risk_values" "r_1"
        )
 SELECT "v"."site_id",
    "v"."visitor_id",
    "v"."visit_count",
    "v"."session_count",
    "v"."first_visit_at",
    "v"."last_visit_at",
    GREATEST("v"."last_visit_at", COALESCE("e"."last_event_at", "v"."last_visit_at"), COALESCE("p"."last_presence_at", "v"."last_visit_at")) AS "last_seen_at",
    COALESCE("cardinality"("v"."ip_addresses"), 0) AS "ip_count",
    "v"."ip_addresses",
    "v"."device_types",
    "v"."operating_systems",
    "v"."browsers",
    "v"."countries",
    "v"."cities",
    "v"."isps",
    "v"."campaign_ids",
    "v"."ad_keywords",
    "v"."traffic_sources",
    "v"."ad_sources",
    "v"."ad_click_visits",
    "v"."google_referrer_visits",
    "v"."direct_or_unknown_visits",
    "v"."referral_visits",
    COALESCE("e"."event_count", (0)::bigint) AS "event_count",
    COALESCE("e"."phone_click_count", (0)::bigint) AS "phone_click_count",
    COALESCE("e"."whatsapp_click_count", (0)::bigint) AS "whatsapp_click_count",
    COALESCE("e"."lead_form_attempt_count", (0)::bigint) AS "lead_form_attempt_count",
    COALESCE("e"."scroll_event_count", (0)::bigint) AS "scroll_event_count",
    COALESCE("e"."total_engagement_ms", (0)::bigint) AS "total_engagement_ms",
    COALESCE("p"."active_session_count", 0) AS "active_session_count",
    (COALESCE("p"."active_session_count", 0) > 0) AS "is_active",
    COALESCE("v"."max_recorded_risk_score", 0) AS "max_recorded_risk_score",
    COALESCE("r"."risk_score", 0) AS "risk_score",
        CASE
            WHEN (COALESCE("r"."risk_score", 0) >= 60) THEN 'high'::"text"
            WHEN (COALESCE("r"."risk_score", 0) >= 30) THEN 'review'::"text"
            ELSE 'low'::"text"
        END AS "risk_level",
    COALESCE("r"."risk_reasons", ARRAY[]::"text"[]) AS "risk_reasons"
   FROM ((("visit_rollup" "v"
     LEFT JOIN "event_rollup" "e" USING ("site_id", "visitor_id"))
     LEFT JOIN "presence_rollup" "p" USING ("site_id", "visitor_id"))
     LEFT JOIN "risk_summary" "r" USING ("site_id", "visitor_id"));


ALTER VIEW "public"."nexora_visitor_profiles_by_site" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."nexora_visitor_profiles_by_site_v2" WITH ("security_invoker"='true') AS
 SELECT "site_id",
    "visitor_id",
    "count"(*) AS "visit_count",
    "count"(DISTINCT "session_id") AS "session_count",
    "min"("created_at") AS "first_visit_at",
    "max"("created_at") AS "last_seen_at",
    "array_remove"("array_agg"(DISTINCT ("ip_address")::"text"), NULL::"text") AS "ip_addresses",
    "array_remove"("array_agg"(DISTINCT "device_type"), NULL::"text") AS "device_types",
    "array_remove"("array_agg"(DISTINCT "operating_system"), NULL::"text") AS "operating_systems",
    "array_remove"("array_agg"(DISTINCT "browser"), NULL::"text") AS "browsers",
    "array_remove"("array_agg"(DISTINCT "country"), NULL::"text") AS "countries",
    "array_remove"("array_agg"(DISTINCT "city"), NULL::"text") AS "cities",
    "array_remove"("array_agg"(DISTINCT "isp"), NULL::"text") AS "isps",
    "array_remove"("array_agg"(DISTINCT "campaign_id"), NULL::"text") AS "campaign_ids",
    "array_remove"("array_agg"(DISTINCT "ad_keyword"), NULL::"text") AS "ad_keywords",
    "array_remove"("array_agg"(DISTINCT "traffic_source"), NULL::"text") AS "traffic_sources",
    "array_remove"("array_agg"(DISTINCT "ad_source"), NULL::"text") AS "ad_sources",
    "count"(*) FILTER (WHERE ((COALESCE(NULLIF("gclid", ''::"text"), NULLIF("gbraid", ''::"text"), NULLIF("wbraid", ''::"text")) IS NOT NULL) OR ("traffic_source" = 'google_ads'::"text") OR ("campaign_id" IS NOT NULL) OR ("ad_group_id" IS NOT NULL))) AS "ad_click_visits"
   FROM "public"."visits" "v"
  WHERE (("site_id" IS NOT NULL) AND ("visitor_id" IS NOT NULL))
  GROUP BY "site_id", "visitor_id";


ALTER VIEW "public"."nexora_visitor_profiles_by_site_v2" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."plans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "price_monthly" numeric(12,2),
    "currency" "text" DEFAULT 'SAR'::"text" NOT NULL,
    "max_sites" integer NOT NULL,
    "max_members" integer DEFAULT 1 NOT NULL,
    "max_monthly_events" bigint,
    "replay_enabled" boolean DEFAULT true NOT NULL,
    "google_ads_enabled" boolean DEFAULT true NOT NULL,
    "ai_enabled" boolean DEFAULT true NOT NULL,
    "features" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 100 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "plans_code_check" CHECK (("code" ~ '^[a-z][a-z0-9_-]{1,39}$'::"text")),
    CONSTRAINT "plans_currency_check" CHECK (("currency" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "plans_features_check" CHECK (("jsonb_typeof"("features") = 'object'::"text")),
    CONSTRAINT "plans_max_members_check" CHECK (("max_members" >= 1)),
    CONSTRAINT "plans_max_monthly_events_check" CHECK ((("max_monthly_events" IS NULL) OR ("max_monthly_events" >= 0))),
    CONSTRAINT "plans_max_sites_check" CHECK (("max_sites" >= 1)),
    CONSTRAINT "plans_name_check" CHECK ((("length"("btrim"("name")) >= 2) AND ("length"("btrim"("name")) <= 80)))
);


ALTER TABLE "public"."plans" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."platform_settings" (
    "setting_key" "text" NOT NULL,
    "setting_value" "text",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "platform_settings_setting_key_check" CHECK (("setting_key" ~ '^[a-z][a-z0-9_]{1,49}$'::"text"))
);


ALTER TABLE "public"."platform_settings" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."session_activity_summary" WITH ("security_invoker"='true') AS
 WITH "visit_rollup" AS (
         SELECT "v_1"."visitor_id",
            "v_1"."session_id",
            "min"("v_1"."created_at") AS "first_visit_at",
            "max"("v_1"."created_at") AS "last_visit_at",
            "count"(*) AS "visits_count",
            "string_agg"(DISTINCT NULLIF("v_1"."traffic_source", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."traffic_source", ''::"text")) AS "source_labels",
            "string_agg"(DISTINCT NULLIF("v_1"."campaign_id", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."campaign_id", ''::"text")) AS "campaign_ids",
            "string_agg"(DISTINCT NULLIF("v_1"."ad_keyword", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."ad_keyword", ''::"text")) AS "keyword_terms",
            "string_agg"(DISTINCT NULLIF(("v_1"."ip_address")::"text", ''::"text"), ', '::"text" ORDER BY NULLIF(("v_1"."ip_address")::"text", ''::"text")) AS "ip_addresses",
            "string_agg"(DISTINCT NULLIF("v_1"."device_type", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."device_type", ''::"text")) AS "device_types",
            "string_agg"(DISTINCT NULLIF("v_1"."country", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."country", ''::"text")) AS "countries",
            "string_agg"(DISTINCT NULLIF("v_1"."city", ''::"text"), ', '::"text" ORDER BY NULLIF("v_1"."city", ''::"text")) AS "cities"
           FROM "public"."visits" "v_1"
          WHERE (("v_1"."visitor_id" IS NOT NULL) AND ("v_1"."session_id" IS NOT NULL))
          GROUP BY "v_1"."visitor_id", "v_1"."session_id"
        ), "event_rollup" AS (
         SELECT "e_1"."visitor_id",
            "e_1"."session_id",
            "min"("e_1"."created_at") AS "first_event_at",
            "max"("e_1"."created_at") AS "last_event_at",
            "count"(*) AS "events_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'page_view'::"text")) AS "page_views",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_clicks",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_clicks",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'lead_form_submit_attempt'::"text")) AS "form_attempts",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'button_click'::"text")) AS "button_clicks",
            COALESCE("sum"(COALESCE("e_1"."engagement_ms", 0)) FILTER (WHERE ("e_1"."event_name" = 'page_engagement'::"text")), (0)::bigint) AS "engagement_ms",
            "string_agg"(DISTINCT COALESCE(NULLIF("e_1"."target_label", ''::"text"), NULLIF("e_1"."target_key", ''::"text")), '، '::"text" ORDER BY COALESCE(NULLIF("e_1"."target_label", ''::"text"), NULLIF("e_1"."target_key", ''::"text"))) AS "clicked_targets"
           FROM "public"."visit_events" "e_1"
          WHERE (("e_1"."visitor_id" IS NOT NULL) AND ("e_1"."session_id" IS NOT NULL))
          GROUP BY "e_1"."visitor_id", "e_1"."session_id"
        )
 SELECT COALESCE("v"."visitor_id", "e"."visitor_id") AS "visitor_id",
    COALESCE("v"."session_id", "e"."session_id") AS "session_id",
    LEAST("v"."first_visit_at", "e"."first_event_at") AS "session_started_at",
    GREATEST("v"."last_visit_at", "e"."last_event_at") AS "last_activity_at",
    (GREATEST((0)::numeric, "floor"(EXTRACT("epoch" FROM (GREATEST("v"."last_visit_at", "e"."last_event_at") - LEAST("v"."first_visit_at", "e"."first_event_at"))))))::bigint AS "observed_span_seconds",
    ("round"(((COALESCE("e"."engagement_ms", (0)::bigint))::numeric / 1000.0)))::bigint AS "engaged_seconds",
    COALESCE("v"."visits_count", (0)::bigint) AS "visits_count",
    COALESCE("e"."page_views", (0)::bigint) AS "page_views",
    COALESCE("e"."events_count", (0)::bigint) AS "events_count",
    COALESCE("e"."phone_clicks", (0)::bigint) AS "phone_clicks",
    COALESCE("e"."whatsapp_clicks", (0)::bigint) AS "whatsapp_clicks",
    COALESCE("e"."form_attempts", (0)::bigint) AS "form_attempts",
    COALESCE("e"."button_clicks", (0)::bigint) AS "button_clicks",
    "v"."source_labels",
    "v"."campaign_ids",
    "v"."keyword_terms",
    "v"."ip_addresses",
    "v"."device_types",
    "v"."countries",
    "v"."cities",
    "e"."clicked_targets"
   FROM ("visit_rollup" "v"
     FULL JOIN "event_rollup" "e" ON ((("v"."visitor_id" = "e"."visitor_id") AND ("v"."session_id" = "e"."session_id"))));


ALTER VIEW "public"."session_activity_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."session_replay_chunks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "recording_id" "uuid" NOT NULL,
    "chunk_index" integer NOT NULL,
    "event_count" integer NOT NULL,
    "events" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "session_replay_chunks_chunk_index_check" CHECK (("chunk_index" >= 0)),
    CONSTRAINT "session_replay_chunks_event_count_check" CHECK (("event_count" > 0)),
    CONSTRAINT "session_replay_chunks_events_check" CHECK (("jsonb_typeof"("events") = 'array'::"text"))
);


ALTER TABLE "public"."session_replay_chunks" OWNER TO "postgres";


COMMENT ON TABLE "public"."session_replay_chunks" IS 'Ordered rrweb event chunks for a page-load recording. Write access is restricted to the track-session-replay Edge Function.';



CREATE TABLE IF NOT EXISTS "public"."session_replay_recordings" (
    "id" "uuid" NOT NULL,
    "site_id" "uuid" NOT NULL,
    "visitor_id" "text" NOT NULL,
    "session_id" "text" NOT NULL,
    "page_url" "text" NOT NULL,
    "page_path" "text" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_event_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ended_at" timestamp with time zone,
    "duration_ms" integer DEFAULT 0 NOT NULL,
    "event_count" integer DEFAULT 0 NOT NULL,
    "chunk_count" integer DEFAULT 0 NOT NULL,
    "viewport_width" integer,
    "viewport_height" integer,
    "consent_version" integer,
    "recording_status" "text" DEFAULT 'recording'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "processing_basis" "text" DEFAULT 'consent'::"text" NOT NULL,
    "privacy_notice_version" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "session_replay_recordings_chunk_count_check" CHECK (("chunk_count" >= 0)),
    CONSTRAINT "session_replay_recordings_duration_ms_check" CHECK (("duration_ms" >= 0)),
    CONSTRAINT "session_replay_recordings_event_count_check" CHECK (("event_count" >= 0)),
    CONSTRAINT "session_replay_recordings_processing_basis_check" CHECK (("processing_basis" = ANY (ARRAY['consent'::"text", 'legitimate_interest'::"text"]))),
    CONSTRAINT "session_replay_recordings_recording_status_check" CHECK (("recording_status" = ANY (ARRAY['recording'::"text", 'completed'::"text", 'interrupted'::"text"])))
);


ALTER TABLE "public"."session_replay_recordings" OWNER TO "postgres";


COMMENT ON TABLE "public"."session_replay_recordings" IS 'NEXORA rrweb recordings. Each row represents one page-load recording within a visitor session.';



COMMENT ON COLUMN "public"."session_replay_recordings"."processing_basis" IS 'Processing basis recorded for this replay: consent for historical opt-in rows, or legitimate_interest only where a documented and applicable assessment supports it.';



COMMENT ON COLUMN "public"."session_replay_recordings"."privacy_notice_version" IS 'Version of the visitor-facing privacy notice applicable when the recording started.';



CREATE TABLE IF NOT EXISTS "public"."site_google_ads_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "google_ads_customer_id" "uuid" NOT NULL,
    "is_primary" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."site_google_ads_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."site_landing_settings" (
    "site_id" "uuid" NOT NULL,
    "connector_type" "text" DEFAULT 'manual'::"text" NOT NULL,
    "landing_tracking_key" "text",
    "landing_tracking_key_hash" "text",
    "connector_verified_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    CONSTRAINT "site_landing_settings_connector_type_check" CHECK (("connector_type" = ANY (ARRAY['manual'::"text", 'vercel'::"text", 'wordpress'::"text"]))),
    CONSTRAINT "site_landing_tracking_key_format" CHECK ((("landing_tracking_key" IS NULL) OR ("landing_tracking_key" ~ '^nx_[a-f0-9]{64}$'::"text"))),
    CONSTRAINT "site_landing_tracking_key_hash_format" CHECK ((("landing_tracking_key_hash" IS NULL) OR ("landing_tracking_key_hash" ~ '^[a-f0-9]{64}$'::"text")))
);


ALTER TABLE "public"."site_landing_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."site_usage_monthly" (
    "site_id" "uuid" NOT NULL,
    "month_start" "date" NOT NULL,
    "event_count" bigint DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "site_usage_monthly_event_count_check" CHECK (("event_count" >= 0))
);


ALTER TABLE "public"."site_usage_monthly" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "base_url" "text" NOT NULL,
    "domain" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "workspace_id" "uuid",
    "site_key_hash" "text",
    "domain_verified_at" timestamp with time zone,
    "tracking_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "verification_token_hash" "text",
    "tracking_key_issued" boolean DEFAULT false NOT NULL,
    "session_replay_enabled" boolean DEFAULT true NOT NULL,
    CONSTRAINT "sites_tracking_status_check" CHECK (("tracking_status" = ANY (ARRAY['pending'::"text", 'active'::"text", 'paused'::"text", 'needs_attention'::"text"])))
);


ALTER TABLE "public"."sites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscription_admin_audit" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "subscription_id" "uuid",
    "workspace_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "old_values" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "new_values" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "changed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    CONSTRAINT "subscription_admin_audit_action_check" CHECK (("action" = ANY (ARRAY['created'::"text", 'updated'::"text", 'activated'::"text", 'cancelled'::"text", 'expired'::"text", 'plan_changed'::"text"])))
);


ALTER TABLE "public"."subscription_admin_audit" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscription_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "subscription_id" "uuid",
    "request_id" "uuid",
    "workspace_id" "uuid" NOT NULL,
    "amount" numeric(12,2),
    "currency" "text" DEFAULT 'SAR'::"text" NOT NULL,
    "method" "text" DEFAULT 'manual_whatsapp'::"text" NOT NULL,
    "reference" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "confirmed_by" "uuid",
    "confirmed_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "subscription_payments_currency_check" CHECK (("currency" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "subscription_payments_method_check" CHECK (("method" = ANY (ARRAY['manual_whatsapp'::"text", 'bank_transfer'::"text", 'cash'::"text", 'other'::"text"]))),
    CONSTRAINT "subscription_payments_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'confirmed'::"text", 'rejected'::"text", 'refunded'::"text"])))
);


ALTER TABLE "public"."subscription_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscription_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workspace_id" "uuid" NOT NULL,
    "plan_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "contact_phone" "text",
    "customer_note" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "payment_reference" "text",
    "admin_note" "text",
    "handled_by" "uuid",
    "handled_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "request_type" "text" DEFAULT 'new'::"text" NOT NULL,
    CONSTRAINT "subscription_requests_request_type_check" CHECK (("request_type" = ANY (ARRAY['new'::"text", 'upgrade'::"text"]))),
    CONSTRAINT "subscription_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."subscription_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workspace_id" "uuid" NOT NULL,
    "plan_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "activated_by" "uuid",
    "admin_notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "limits_override" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "features_override" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "subscriptions_check" CHECK ((("ends_at" IS NULL) OR ("starts_at" IS NULL) OR ("ends_at" > "starts_at"))),
    CONSTRAINT "subscriptions_features_override_object_check" CHECK (("jsonb_typeof"("features_override") = 'object'::"text")),
    CONSTRAINT "subscriptions_limits_override_object_check" CHECK (("jsonb_typeof"("limits_override") = 'object'::"text")),
    CONSTRAINT "subscriptions_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'active'::"text", 'past_due'::"text", 'cancelled'::"text", 'expired'::"text"])))
);


ALTER TABLE "public"."subscriptions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tracking_diagnostics" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "component" "text" NOT NULL,
    "error_code" "text" NOT NULL,
    "page_path" "text" DEFAULT '/'::"text" NOT NULL,
    "last_http_status" smallint,
    "severity" "text" DEFAULT 'warning'::"text" NOT NULL,
    "status" "text" DEFAULT 'resolved'::"text" NOT NULL,
    "occurrence_count" integer DEFAULT 1 NOT NULL,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tracking_diagnostics_component_check" CHECK (("component" = ANY (ARRAY['tracker'::"text", 'landing_page'::"text", 'integration'::"text"]))),
    CONSTRAINT "tracking_diagnostics_error_code_check" CHECK (("error_code" = ANY (ARRAY['visit_network_error'::"text", 'visit_http_error'::"text", 'events_network_error'::"text", 'events_http_error'::"text", 'presence_network_error'::"text", 'presence_http_error'::"text", 'asset_load_error'::"text", 'replay_load_error'::"text"]))),
    CONSTRAINT "tracking_diagnostics_last_http_status_check" CHECK ((("last_http_status" IS NULL) OR (("last_http_status" >= 100) AND ("last_http_status" <= 599)))),
    CONSTRAINT "tracking_diagnostics_occurrence_count_check" CHECK (("occurrence_count" > 0)),
    CONSTRAINT "tracking_diagnostics_page_path_check" CHECK ((("length"("page_path") >= 1) AND ("length"("page_path") <= 800))),
    CONSTRAINT "tracking_diagnostics_severity_check" CHECK (("severity" = ANY (ARRAY['warning'::"text", 'error'::"text"]))),
    CONSTRAINT "tracking_diagnostics_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'resolved'::"text"])))
);


ALTER TABLE "public"."tracking_diagnostics" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."visitor_activity_timeline" WITH ("security_invoker"='true') AS
 SELECT ("v"."id")::"text" AS "activity_id",
    "v"."visitor_id",
    "v"."session_id",
    "v"."created_at",
    'visit'::"text" AS "activity_type",
    'page_visit'::"text" AS "event_name",
    ("v"."ip_address")::"text" AS "ip_address",
    COALESCE(NULLIF("regexp_replace"("v"."page_url", '^https?://[^/]+'::"text", ''::"text"), ''::"text"), '/'::"text") AS "page_path",
    NULL::"text" AS "target_type",
    NULL::"text" AS "target_path",
    "jsonb_build_object"('device_type', "v"."device_type", 'operating_system', "v"."operating_system", 'browser', "v"."browser", 'country', "v"."country", 'city', "v"."city", 'isp', "v"."isp", 'traffic_source', "v"."traffic_source", 'campaign_id', "v"."campaign_id", 'ad_group_id', "v"."ad_group_id", 'ad_keyword', "v"."ad_keyword", 'ad_match_type', "v"."ad_match_type", 'ad_creative_id', "v"."ad_creative_id", 'has_gclid', (COALESCE("v"."gclid", ''::"text") <> ''::"text"), 'has_gbraid', (COALESCE("v"."gbraid", ''::"text") <> ''::"text"), 'has_wbraid', (COALESCE("v"."wbraid", ''::"text") <> ''::"text")) AS "details"
   FROM "public"."visits" "v"
UNION ALL
 SELECT ("e"."id")::"text" AS "activity_id",
    "e"."visitor_id",
    "e"."session_id",
    "e"."created_at",
    'event'::"text" AS "activity_type",
    "e"."event_name",
    ("e"."ip_address")::"text" AS "ip_address",
    "e"."page_path",
    "e"."target_type",
    "e"."target_path",
    "jsonb_build_object"('scroll_percent', "e"."scroll_percent", 'engagement_ms', "e"."engagement_ms") AS "details"
   FROM "public"."visit_events" "e";


ALTER VIEW "public"."visitor_activity_timeline" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."visitor_favorites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "visitor_id" "text" NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "visitor_favorites_visitor_id_check" CHECK ((("length"("btrim"("visitor_id")) >= 1) AND ("length"("btrim"("visitor_id")) <= 200)))
);


ALTER TABLE "public"."visitor_favorites" OWNER TO "postgres";


COMMENT ON TABLE "public"."visitor_favorites" IS 'Per-user starred visitor profiles, scoped to a NEXORA site.';



CREATE OR REPLACE VIEW "public"."visitor_profiles" WITH ("security_invoker"='true') AS
 WITH "visit_rollup" AS (
         SELECT "v_1"."visitor_id",
            "count"(*) AS "visit_count",
            "count"(DISTINCT "v_1"."session_id") AS "session_count",
            "min"("v_1"."created_at") AS "first_visit_at",
            "max"("v_1"."created_at") AS "last_visit_at",
            "array_remove"("array_agg"(DISTINCT ("v_1"."ip_address")::"text"), NULL::"text") AS "ip_addresses",
            "array_remove"("array_agg"(DISTINCT "v_1"."device_type"), NULL::"text") AS "device_types",
            "array_remove"("array_agg"(DISTINCT "v_1"."operating_system"), NULL::"text") AS "operating_systems",
            "array_remove"("array_agg"(DISTINCT "v_1"."browser"), NULL::"text") AS "browsers",
            "array_remove"("array_agg"(DISTINCT "v_1"."country"), NULL::"text") AS "countries",
            "array_remove"("array_agg"(DISTINCT "v_1"."city"), NULL::"text") AS "cities",
            "array_remove"("array_agg"(DISTINCT "v_1"."isp"), NULL::"text") AS "isps",
            "array_remove"("array_agg"(DISTINCT "v_1"."campaign_id"), NULL::"text") AS "campaign_ids",
            "array_remove"("array_agg"(DISTINCT "v_1"."ad_keyword"), NULL::"text") AS "ad_keywords",
            "array_remove"("array_agg"(DISTINCT "v_1"."traffic_source"), NULL::"text") AS "traffic_sources",
            "array_remove"("array_agg"(DISTINCT "v_1"."ad_source"), NULL::"text") AS "ad_sources",
            "count"(*) FILTER (WHERE ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL))) AS "ad_click_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'google_referral'::"text")) AS "google_referrer_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'direct_or_unknown'::"text")) AS "direct_or_unknown_visits",
            "count"(*) FILTER (WHERE ("v_1"."traffic_source" = 'referral'::"text")) AS "referral_visits",
            "max"("v_1"."risk_score") AS "max_recorded_risk_score"
           FROM "public"."visits" "v_1"
          GROUP BY "v_1"."visitor_id"
        ), "event_rollup" AS (
         SELECT "e_1"."visitor_id",
            "count"(*) AS "event_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'phone_click'::"text")) AS "phone_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'whatsapp_click'::"text")) AS "whatsapp_click_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'lead_form_submit_attempt'::"text")) AS "lead_form_attempt_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'scroll_depth'::"text")) AS "scroll_event_count",
            "count"(*) FILTER (WHERE ("e_1"."event_name" = 'page_engagement'::"text")) AS "engagement_event_count",
            COALESCE("sum"("e_1"."engagement_ms"), (0)::bigint) AS "total_engagement_ms",
            "max"("e_1"."created_at") AS "last_event_at"
           FROM "public"."visit_events" "e_1"
          GROUP BY "e_1"."visitor_id"
        ), "presence_rollup" AS (
         SELECT "p_1"."visitor_id",
            ("count"(DISTINCT "p_1"."session_id") FILTER (WHERE ("p_1"."last_seen_at" >= ("now"() - '00:02:00'::interval))))::integer AS "active_session_count",
            "max"("p_1"."last_seen_at") AS "last_presence_at"
           FROM "public"."visitor_presence" "p_1"
          GROUP BY "p_1"."visitor_id"
        ), "risk_visit_24h" AS (
         SELECT "v_1"."visitor_id",
            ("count"(*) FILTER (WHERE ("v_1"."created_at" >= ("now"() - '24:00:00'::interval))))::integer AS "visits_24h",
            ("count"(*) FILTER (WHERE (("v_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ((COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL) OR ("v_1"."traffic_source" = 'google_ads'::"text") OR ("v_1"."campaign_id" IS NOT NULL) OR ("v_1"."ad_group_id" IS NOT NULL)))))::integer AS "ad_visits_24h"
           FROM "public"."visits" "v_1"
          GROUP BY "v_1"."visitor_id"
        ), "risk_event_24h" AS (
         SELECT "e_1"."visitor_id",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ("e_1"."event_name" = 'scroll_depth'::"text"))))::integer AS "scroll_events_24h",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND ("e_1"."event_name" = 'page_engagement'::"text"))))::integer AS "engagement_events_24h",
            ("count"(*) FILTER (WHERE (("e_1"."created_at" >= ("now"() - '00:10:00'::interval)) AND ("e_1"."event_name" = ANY (ARRAY['phone_click'::"text", 'whatsapp_click'::"text"])))))::integer AS "contact_clicks_10m"
           FROM "public"."visit_events" "e_1"
          GROUP BY "e_1"."visitor_id"
        ), "repeated_click_ids" AS (
         SELECT "x"."visitor_id",
            ("sum"(("x"."click_sessions" - 1)))::integer AS "repeated_click_id_count"
           FROM ( SELECT "v_1"."visitor_id",
                    COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) AS "click_id",
                    ("count"(DISTINCT "v_1"."session_id"))::integer AS "click_sessions"
                   FROM "public"."visits" "v_1"
                  WHERE (("v_1"."created_at" >= ("now"() - '24:00:00'::interval)) AND (COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text")) IS NOT NULL))
                  GROUP BY "v_1"."visitor_id", COALESCE(NULLIF("v_1"."gclid", ''::"text"), NULLIF("v_1"."gbraid", ''::"text"), NULLIF("v_1"."wbraid", ''::"text"))
                 HAVING ("count"(DISTINCT "v_1"."session_id") > 1)) "x"
          GROUP BY "x"."visitor_id"
        ), "risk_values" AS (
         SELECT "v_1"."visitor_id",
            COALESCE("rv"."visits_24h", 0) AS "visits_24h",
            COALESCE("rv"."ad_visits_24h", 0) AS "ad_visits_24h",
            COALESCE("re"."scroll_events_24h", 0) AS "scroll_events_24h",
            COALESCE("re"."engagement_events_24h", 0) AS "engagement_events_24h",
            COALESCE("re"."contact_clicks_10m", 0) AS "contact_clicks_10m",
            COALESCE("rc"."repeated_click_id_count", 0) AS "repeated_click_id_count"
           FROM ((("visit_rollup" "v_1"
             LEFT JOIN "risk_visit_24h" "rv" USING ("visitor_id"))
             LEFT JOIN "risk_event_24h" "re" USING ("visitor_id"))
             LEFT JOIN "repeated_click_ids" "rc" USING ("visitor_id"))
        ), "risk_summary" AS (
         SELECT "r_1"."visitor_id",
            "r_1"."visits_24h",
            "r_1"."ad_visits_24h",
            "r_1"."scroll_events_24h",
            "r_1"."engagement_events_24h",
            "r_1"."contact_clicks_10m",
            "r_1"."repeated_click_id_count",
            LEAST(100, ((((
                CASE
                    WHEN ("r_1"."visits_24h" >= 10) THEN 20
                    ELSE 0
                END +
                CASE
                    WHEN ("r_1"."ad_visits_24h" >= 5) THEN 20
                    ELSE 0
                END) +
                CASE
                    WHEN ("r_1"."repeated_click_id_count" >= 1) THEN 15
                    ELSE 0
                END) +
                CASE
                    WHEN (("r_1"."ad_visits_24h" >= 3) AND ("r_1"."engagement_events_24h" = 0) AND ("r_1"."scroll_events_24h" = 0)) THEN 15
                    ELSE 0
                END) +
                CASE
                    WHEN ("r_1"."contact_clicks_10m" >= 5) THEN 10
                    ELSE 0
                END)) AS "risk_score",
            "array_remove"(ARRAY[
                CASE
                    WHEN ("r_1"."visits_24h" >= 10) THEN 'عدد زيارات مرتفع خلال 24 ساعة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."ad_visits_24h" >= 5) THEN 'زيارات متعددة بمعرفات إعلانية خلال 24 ساعة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."repeated_click_id_count" >= 1) THEN 'تكرار معرّف نقرة إعلانية عبر جلسات مختلفة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN (("r_1"."ad_visits_24h" >= 3) AND ("r_1"."engagement_events_24h" = 0) AND ("r_1"."scroll_events_24h" = 0)) THEN 'زيارات إعلانية دون أحداث تفاعل مسجلة'::"text"
                    ELSE NULL::"text"
                END,
                CASE
                    WHEN ("r_1"."contact_clicks_10m" >= 5) THEN 'ضغطات اتصال/واتساب كثيرة خلال 10 دقائق'::"text"
                    ELSE NULL::"text"
                END], NULL::"text") AS "risk_reasons"
           FROM "risk_values" "r_1"
        )
 SELECT "v"."visitor_id",
    "v"."visit_count",
    "v"."session_count",
    "v"."first_visit_at",
    "v"."last_visit_at",
    GREATEST("v"."last_visit_at", COALESCE("e"."last_event_at", "v"."last_visit_at"), COALESCE("p"."last_presence_at", "v"."last_visit_at")) AS "last_seen_at",
    COALESCE("cardinality"("v"."ip_addresses"), 0) AS "ip_count",
    "v"."ip_addresses",
    "v"."device_types",
    "v"."operating_systems",
    "v"."browsers",
    "v"."countries",
    "v"."cities",
    "v"."isps",
    "v"."campaign_ids",
    "v"."ad_keywords",
    "v"."traffic_sources",
    "v"."ad_sources",
    "v"."ad_click_visits",
    "v"."google_referrer_visits",
    "v"."direct_or_unknown_visits",
    "v"."referral_visits",
    COALESCE("e"."event_count", (0)::bigint) AS "event_count",
    COALESCE("e"."phone_click_count", (0)::bigint) AS "phone_click_count",
    COALESCE("e"."whatsapp_click_count", (0)::bigint) AS "whatsapp_click_count",
    COALESCE("e"."lead_form_attempt_count", (0)::bigint) AS "lead_form_attempt_count",
    COALESCE("e"."scroll_event_count", (0)::bigint) AS "scroll_event_count",
    COALESCE("e"."total_engagement_ms", (0)::bigint) AS "total_engagement_ms",
    COALESCE("p"."active_session_count", 0) AS "active_session_count",
    (COALESCE("p"."active_session_count", 0) > 0) AS "is_active",
    COALESCE("v"."max_recorded_risk_score", 0) AS "max_recorded_risk_score",
    COALESCE("r"."risk_score", 0) AS "risk_score",
        CASE
            WHEN (COALESCE("r"."risk_score", 0) >= 60) THEN 'high'::"text"
            WHEN (COALESCE("r"."risk_score", 0) >= 30) THEN 'review'::"text"
            ELSE 'low'::"text"
        END AS "risk_level",
    COALESCE("r"."risk_reasons", ARRAY[]::"text"[]) AS "risk_reasons"
   FROM ((("visit_rollup" "v"
     LEFT JOIN "event_rollup" "e" USING ("visitor_id"))
     LEFT JOIN "presence_rollup" "p" USING ("visitor_id"))
     LEFT JOIN "risk_summary" "r" USING ("visitor_id"));


ALTER VIEW "public"."visitor_profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."workspace_members" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "workspace_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'owner'::"text" NOT NULL,
    "invited_by" "uuid",
    "joined_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workspace_members_role_check" CHECK (("role" = ANY (ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text", 'viewer'::"text"])))
);


ALTER TABLE "public"."workspace_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."workspaces" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "owner_user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "workspaces_name_check" CHECK ((("length"("btrim"("name")) >= 2) AND ("length"("btrim"("name")) <= 120))),
    CONSTRAINT "workspaces_slug_check" CHECK (("slug" ~ '^[a-z0-9][a-z0-9-]{1,62}$'::"text")),
    CONSTRAINT "workspaces_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'suspended'::"text", 'closed'::"text"])))
);


ALTER TABLE "public"."workspaces" OWNER TO "postgres";


ALTER TABLE ONLY "private"."analytics_admins"
    ADD CONSTRAINT "analytics_admins_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "private"."presence_rate_limits"
    ADD CONSTRAINT "presence_rate_limits_pkey" PRIMARY KEY ("ip_address", "window_start");



ALTER TABLE ONLY "private"."tracking_rate_limits"
    ADD CONSTRAINT "tracking_rate_limits_pkey" PRIMARY KEY ("ip_address", "window_start");



ALTER TABLE ONLY "public"."ai_visitor_reviews"
    ADD CONSTRAINT "ai_visitor_reviews_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."click_quality_reports"
    ADD CONSTRAINT "click_quality_reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crm_lead_activities"
    ADD CONSTRAINT "crm_lead_activities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_account_change_requests"
    ADD CONSTRAINT "google_ads_account_change_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_customers"
    ADD CONSTRAINT "google_ads_customers_connection_id_customer_id_key" UNIQUE ("connection_id", "customer_id");



ALTER TABLE ONLY "public"."google_ads_customers"
    ADD CONSTRAINT "google_ads_customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_queue"
    ADD CONSTRAINT "google_ads_geo_exclusion_queue_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_queue"
    ADD CONSTRAINT "google_ads_geo_exclusion_queue_visit_campaign_unique" UNIQUE ("visit_id", "customer_id", "campaign_id");



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_settings"
    ADD CONSTRAINT "google_ads_geo_exclusion_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_settings"
    ADD CONSTRAINT "google_ads_geo_settings_site_account_campaign_unique" UNIQUE ("site_id", "customer_id", "campaign_id");



ALTER TABLE ONLY "public"."google_ads_ip_exclusion_audit"
    ADD CONSTRAINT "google_ads_ip_exclusion_audit_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_oauth_connections"
    ADD CONSTRAINT "google_ads_oauth_connections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."google_ads_oauth_states"
    ADD CONSTRAINT "google_ads_oauth_states_pkey" PRIMARY KEY ("state");



ALTER TABLE ONLY "public"."ip_geo_cache"
    ADD CONSTRAINT "ip_geo_cache_pkey" PRIMARY KEY ("ip_address");



ALTER TABLE ONLY "public"."landing_page_submissions"
    ADD CONSTRAINT "landing_page_submissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."landing_pages"
    ADD CONSTRAINT "landing_pages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."plans"
    ADD CONSTRAINT "plans_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."plans"
    ADD CONSTRAINT "plans_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_settings"
    ADD CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("setting_key");



ALTER TABLE ONLY "public"."session_replay_chunks"
    ADD CONSTRAINT "session_replay_chunks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_replay_chunks"
    ADD CONSTRAINT "session_replay_chunks_recording_id_chunk_index_key" UNIQUE ("recording_id", "chunk_index");



ALTER TABLE ONLY "public"."session_replay_recordings"
    ADD CONSTRAINT "session_replay_recordings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_google_ads_accounts"
    ADD CONSTRAINT "site_google_ads_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_google_ads_accounts"
    ADD CONSTRAINT "site_google_ads_accounts_site_id_google_ads_customer_id_key" UNIQUE ("site_id", "google_ads_customer_id");



ALTER TABLE ONLY "public"."site_landing_settings"
    ADD CONSTRAINT "site_landing_settings_pkey" PRIMARY KEY ("site_id");



ALTER TABLE ONLY "public"."site_usage_monthly"
    ADD CONSTRAINT "site_usage_monthly_pkey" PRIMARY KEY ("site_id", "month_start");



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_domain_key" UNIQUE ("domain");



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscription_admin_audit"
    ADD CONSTRAINT "subscription_admin_audit_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscription_payments"
    ADD CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscription_requests"
    ADD CONSTRAINT "subscription_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tracking_diagnostics"
    ADD CONSTRAINT "tracking_diagnostics_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tracking_diagnostics"
    ADD CONSTRAINT "tracking_diagnostics_site_id_component_error_code_page_path_key" UNIQUE ("site_id", "component", "error_code", "page_path");



ALTER TABLE ONLY "public"."visit_events"
    ADD CONSTRAINT "visit_events_client_event_id_key" UNIQUE ("client_event_id");



ALTER TABLE ONLY "public"."visit_events"
    ADD CONSTRAINT "visit_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."visitor_favorites"
    ADD CONSTRAINT "visitor_favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."visitor_favorites"
    ADD CONSTRAINT "visitor_favorites_site_visitor_user_unique" UNIQUE ("site_id", "visitor_id", "user_id");



ALTER TABLE ONLY "public"."visitor_presence"
    ADD CONSTRAINT "visitor_presence_pkey" PRIMARY KEY ("visitor_id", "session_id");



ALTER TABLE ONLY "public"."visits"
    ADD CONSTRAINT "visits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."workspace_members"
    ADD CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."workspace_members"
    ADD CONSTRAINT "workspace_members_workspace_id_user_id_key" UNIQUE ("workspace_id", "user_id");



ALTER TABLE ONLY "public"."workspaces"
    ADD CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."workspaces"
    ADD CONSTRAINT "workspaces_slug_key" UNIQUE ("slug");



CREATE INDEX "ai_visitor_reviews_site_outcome_created_idx" ON "public"."ai_visitor_reviews" USING "btree" ("site_id", "review_outcome", "created_at" DESC);



CREATE INDEX "ai_visitor_reviews_site_visitor_created_idx" ON "public"."ai_visitor_reviews" USING "btree" ("site_id", "visitor_id", "created_at" DESC);



CREATE INDEX "click_quality_reports_site_created_idx" ON "public"."click_quality_reports" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "crm_lead_activities_site_lead_time_idx" ON "public"."crm_lead_activities" USING "btree" ("site_id", "lead_id", "occurred_at" DESC);



CREATE INDEX "crm_leads_site_email_idx" ON "public"."crm_leads" USING "btree" ("site_id", "lower"("email")) WHERE ("email" IS NOT NULL);



CREATE INDEX "crm_leads_site_follow_up_idx" ON "public"."crm_leads" USING "btree" ("site_id", "next_follow_up_at") WHERE ("next_follow_up_at" IS NOT NULL);



CREATE INDEX "crm_leads_site_landing_page_idx" ON "public"."crm_leads" USING "btree" ("site_id", "source_landing_page_id", "created_at" DESC) WHERE ("source_landing_page_id" IS NOT NULL);



CREATE INDEX "crm_leads_site_landing_path_created_v44_idx" ON "public"."crm_leads" USING "btree" ("site_id", "landing_path", "created_at" DESC) WHERE ("landing_path" IS NOT NULL);



CREATE INDEX "crm_leads_site_phone_idx" ON "public"."crm_leads" USING "btree" ("site_id", "phone") WHERE ("phone" IS NOT NULL);



CREATE INDEX "crm_leads_site_status_updated_idx" ON "public"."crm_leads" USING "btree" ("site_id", "status", "updated_at" DESC);



CREATE INDEX "crm_leads_site_visitor_idx" ON "public"."crm_leads" USING "btree" ("site_id", "visitor_id") WHERE ("visitor_id" IS NOT NULL);



CREATE UNIQUE INDEX "google_ads_account_change_one_pending_per_site_idx" ON "public"."google_ads_account_change_requests" USING "btree" ("site_id") WHERE ("status" = 'pending'::"text");



CREATE INDEX "google_ads_account_change_requests_site_created_idx" ON "public"."google_ads_account_change_requests" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "google_ads_account_change_requests_status_created_idx" ON "public"."google_ads_account_change_requests" USING "btree" ("status", "created_at");



CREATE INDEX "google_ads_connections_workspace_status_idx" ON "public"."google_ads_oauth_connections" USING "btree" ("workspace_id", "connection_status", "created_at" DESC);



CREATE INDEX "google_ads_geo_queue_ip_idx" ON "public"."google_ads_geo_exclusion_queue" USING "btree" ("site_id", "ip_address", "created_at" DESC);



CREATE INDEX "google_ads_geo_queue_pending_idx" ON "public"."google_ads_geo_exclusion_queue" USING "btree" ("status", "next_attempt_at", "created_at") WHERE ("status" = ANY (ARRAY['pending'::"text", 'failed'::"text"]));



CREATE INDEX "google_ads_geo_queue_site_campaign_idx" ON "public"."google_ads_geo_exclusion_queue" USING "btree" ("site_id", "customer_id", "campaign_id", "created_at" DESC);



CREATE INDEX "google_ads_geo_settings_site_enabled_idx" ON "public"."google_ads_geo_exclusion_settings" USING "btree" ("site_id", "enabled", "customer_id", "campaign_id");



CREATE INDEX "google_ads_ip_exclusion_audit_site_created_idx" ON "public"."google_ads_ip_exclusion_audit" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "google_ads_ip_exclusion_audit_site_ip_created_idx" ON "public"."google_ads_ip_exclusion_audit" USING "btree" ("site_id", "ip_address", "created_at" DESC);



CREATE INDEX "google_ads_oauth_connections_workspace_idx" ON "public"."google_ads_oauth_connections" USING "btree" ("workspace_id", "created_at" DESC);



CREATE INDEX "google_ads_oauth_states_expiry_idx" ON "public"."google_ads_oauth_states" USING "btree" ("expires_at");



CREATE INDEX "google_ads_oauth_states_workspace_site_idx" ON "public"."google_ads_oauth_states" USING "btree" ("workspace_id", "site_id", "expires_at" DESC);



CREATE INDEX "idx_session_replay_chunks_recording" ON "public"."session_replay_chunks" USING "btree" ("recording_id", "chunk_index");



CREATE INDEX "idx_session_replay_recordings_site_session" ON "public"."session_replay_recordings" USING "btree" ("site_id", "session_id", "started_at" DESC);



CREATE INDEX "idx_session_replay_recordings_visitor" ON "public"."session_replay_recordings" USING "btree" ("visitor_id", "started_at" DESC);



CREATE INDEX "landing_page_submissions_rate_idx" ON "public"."landing_page_submissions" USING "btree" ("page_id", "request_hash", "created_at" DESC);



CREATE UNIQUE INDEX "landing_pages_site_slug_unique" ON "public"."landing_pages" USING "btree" ("site_id", "slug");



CREATE INDEX "landing_pages_site_status_updated_idx" ON "public"."landing_pages" USING "btree" ("site_id", "status", "updated_at" DESC);



CREATE INDEX "nexora_sites_workspace_created_idx" ON "public"."sites" USING "btree" ("workspace_id", "created_at" DESC);



CREATE INDEX "nexora_subscription_admin_audit_active_idx" ON "public"."subscription_admin_audit" USING "btree" ("created_at" DESC) WHERE ("archived_at" IS NULL);



CREATE INDEX "nexora_subscription_admin_audit_created_idx" ON "public"."subscription_admin_audit" USING "btree" ("created_at" DESC);



CREATE INDEX "replay_recordings_site_started_idx" ON "public"."session_replay_recordings" USING "btree" ("site_id", "started_at" DESC);



CREATE UNIQUE INDEX "site_google_ads_one_primary_per_site" ON "public"."site_google_ads_accounts" USING "btree" ("site_id") WHERE ("is_primary" = true);



CREATE UNIQUE INDEX "site_landing_tracking_key_hash_unique" ON "public"."site_landing_settings" USING "btree" ("landing_tracking_key_hash") WHERE ("landing_tracking_key_hash" IS NOT NULL);



CREATE INDEX "site_usage_monthly_month_idx" ON "public"."site_usage_monthly" USING "btree" ("month_start" DESC);



CREATE UNIQUE INDEX "sites_domain_canonical_unique_ci" ON "public"."sites" USING "btree" ("lower"("regexp_replace"("domain", '^www[.]'::"text", ''::"text")));



CREATE UNIQUE INDEX "sites_domain_unique_ci" ON "public"."sites" USING "btree" ("lower"("domain"));



CREATE UNIQUE INDEX "sites_site_key_hash_unique" ON "public"."sites" USING "btree" ("site_key_hash") WHERE ("site_key_hash" IS NOT NULL);



CREATE INDEX "sites_workspace_idx" ON "public"."sites" USING "btree" ("workspace_id", "created_at" DESC);



CREATE INDEX "subscription_admin_audit_active_idx" ON "public"."subscription_admin_audit" USING "btree" ("created_at" DESC) WHERE ("archived_at" IS NULL);



CREATE INDEX "subscription_admin_audit_workspace_idx" ON "public"."subscription_admin_audit" USING "btree" ("workspace_id", "created_at" DESC);



CREATE INDEX "subscription_payments_workspace_idx" ON "public"."subscription_payments" USING "btree" ("workspace_id", "created_at" DESC);



CREATE UNIQUE INDEX "subscription_requests_one_pending_per_workspace" ON "public"."subscription_requests" USING "btree" ("workspace_id") WHERE ("status" = 'pending'::"text");



CREATE INDEX "subscription_requests_status_created_idx" ON "public"."subscription_requests" USING "btree" ("status", "created_at" DESC);



CREATE UNIQUE INDEX "subscriptions_one_active_per_workspace" ON "public"."subscriptions" USING "btree" ("workspace_id") WHERE ("status" = 'active'::"text");



CREATE INDEX "subscriptions_workspace_status_idx" ON "public"."subscriptions" USING "btree" ("workspace_id", "status", "ends_at" DESC);



CREATE INDEX "tracking_diagnostics_site_last_seen_idx" ON "public"."tracking_diagnostics" USING "btree" ("site_id", "last_seen_at" DESC);



CREATE INDEX "visit_events_ip_created_idx" ON "public"."visit_events" USING "btree" ("ip_address", "created_at" DESC);



CREATE INDEX "visit_events_name_created_idx" ON "public"."visit_events" USING "btree" ("event_name", "created_at" DESC);



CREATE INDEX "visit_events_session_created_idx" ON "public"."visit_events" USING "btree" ("session_id", "created_at" DESC);



CREATE INDEX "visit_events_site_created_at_idx" ON "public"."visit_events" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "visit_events_site_created_idx" ON "public"."visit_events" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "visit_events_site_page_created_v44_idx" ON "public"."visit_events" USING "btree" ("site_id", "page_path", "created_at" DESC);



CREATE INDEX "visit_events_site_visitor_session_idx" ON "public"."visit_events" USING "btree" ("site_id", "visitor_id", "session_id");



CREATE INDEX "visit_events_visitor_created_idx" ON "public"."visit_events" USING "btree" ("visitor_id", "created_at" DESC);



CREATE INDEX "visitor_favorites_site_user_idx" ON "public"."visitor_favorites" USING "btree" ("site_id", "user_id", "created_at" DESC);



CREATE INDEX "visitor_presence_ip_last_seen_idx" ON "public"."visitor_presence" USING "btree" ("ip_address", "last_seen_at" DESC);



CREATE INDEX "visitor_presence_last_seen_idx" ON "public"."visitor_presence" USING "btree" ("last_seen_at" DESC);



CREATE INDEX "visitor_presence_site_idx" ON "public"."visitor_presence" USING "btree" ("site_id");



CREATE INDEX "visitor_presence_site_last_seen_idx" ON "public"."visitor_presence" USING "btree" ("site_id", "last_seen_at" DESC);



CREATE INDEX "visits_campaign_created_at_desc_idx" ON "public"."visits" USING "btree" ("campaign_id", "created_at" DESC);



CREATE INDEX "visits_created_at_idx" ON "public"."visits" USING "btree" ("created_at" DESC);



CREATE INDEX "visits_gclid_idx" ON "public"."visits" USING "btree" ("gclid");



CREATE INDEX "visits_ip_address_idx" ON "public"."visits" USING "btree" ("ip_address");



CREATE INDEX "visits_ip_created_at_desc_idx" ON "public"."visits" USING "btree" ("ip_address", "created_at" DESC);



CREATE INDEX "visits_session_created_idx" ON "public"."visits" USING "btree" ("visitor_id", "session_id", "created_at" DESC);



CREATE INDEX "visits_session_id_idx" ON "public"."visits" USING "btree" ("session_id");



CREATE UNIQUE INDEX "visits_site_client_visit_id_unique" ON "public"."visits" USING "btree" ("site_id", "client_visit_id");



CREATE INDEX "visits_site_created_at_idx" ON "public"."visits" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "visits_site_created_idx" ON "public"."visits" USING "btree" ("site_id", "created_at" DESC);



CREATE INDEX "visits_site_landing_path_created_idx" ON "public"."visits" USING "btree" ("site_id", "landing_path", "created_at" DESC);



CREATE INDEX "visits_site_landing_path_created_v44_idx" ON "public"."visits" USING "btree" ("site_id", "landing_path", "created_at" DESC);



CREATE INDEX "visits_site_visitor_session_idx" ON "public"."visits" USING "btree" ("site_id", "visitor_id", "session_id");



CREATE INDEX "visits_traffic_source_created_at_desc_idx" ON "public"."visits" USING "btree" ("traffic_source", "created_at" DESC);



CREATE INDEX "visits_visitor_id_idx" ON "public"."visits" USING "btree" ("visitor_id");



CREATE INDEX "workspace_members_user_idx" ON "public"."workspace_members" USING "btree" ("user_id", "workspace_id");



CREATE INDEX "workspace_members_workspace_idx" ON "public"."workspace_members" USING "btree" ("workspace_id", "role");



CREATE OR REPLACE TRIGGER "nexora_crm_landing_attribution" BEFORE INSERT OR UPDATE ON "public"."crm_leads" FOR EACH ROW EXECUTE FUNCTION "public"."nexora_validate_crm_landing_attribution"();



CREATE OR REPLACE TRIGGER "nexora_crm_leads_validate" BEFORE INSERT OR UPDATE ON "public"."crm_leads" FOR EACH ROW EXECUTE FUNCTION "public"."nexora_validate_crm_lead"();



CREATE OR REPLACE TRIGGER "nexora_geo_queue_settings_change" AFTER INSERT OR UPDATE OF "enabled", "allowed_cities", "allowed_country_code" ON "public"."google_ads_geo_exclusion_settings" FOR EACH ROW EXECUTE FUNCTION "public"."nexora_geo_queue_after_settings_change"();



CREATE OR REPLACE TRIGGER "nexora_geo_queue_visit_insert" AFTER INSERT ON "public"."visits" FOR EACH ROW EXECUTE FUNCTION "public"."nexora_geo_queue_after_visit_insert"();



CREATE OR REPLACE TRIGGER "nexora_landing_page_touch" BEFORE UPDATE ON "public"."landing_pages" FOR EACH ROW EXECUTE FUNCTION "public"."nexora_touch_landing_page_updated_at"();



CREATE OR REPLACE TRIGGER "plans_touch_updated_at" BEFORE UPDATE ON "public"."plans" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "subscription_requests_touch_updated_at" BEFORE UPDATE ON "public"."subscription_requests" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "subscriptions_touch_updated_at" BEFORE UPDATE ON "public"."subscriptions" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "workspaces_touch_updated_at" BEFORE UPDATE ON "public"."workspaces" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();



ALTER TABLE ONLY "private"."analytics_admins"
    ADD CONSTRAINT "analytics_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ai_visitor_reviews"
    ADD CONSTRAINT "ai_visitor_reviews_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."ai_visitor_reviews"
    ADD CONSTRAINT "ai_visitor_reviews_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."click_quality_reports"
    ADD CONSTRAINT "click_quality_reports_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."click_quality_reports"
    ADD CONSTRAINT "click_quality_reports_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crm_lead_activities"
    ADD CONSTRAINT "crm_lead_activities_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm_lead_activities"
    ADD CONSTRAINT "crm_lead_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."crm_leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crm_lead_activities"
    ADD CONSTRAINT "crm_lead_activities_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_source_landing_page_id_fkey" FOREIGN KEY ("source_landing_page_id") REFERENCES "public"."landing_pages"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_source_visit_id_fkey" FOREIGN KEY ("source_visit_id") REFERENCES "public"."visits"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."crm_leads"
    ADD CONSTRAINT "crm_leads_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."google_ads_account_change_requests"
    ADD CONSTRAINT "google_ads_account_change_requests_handled_by_fkey" FOREIGN KEY ("handled_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."google_ads_account_change_requests"
    ADD CONSTRAINT "google_ads_account_change_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."google_ads_account_change_requests"
    ADD CONSTRAINT "google_ads_account_change_requests_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_account_change_requests"
    ADD CONSTRAINT "google_ads_account_change_requests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_customers"
    ADD CONSTRAINT "google_ads_customers_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."google_ads_oauth_connections"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_queue"
    ADD CONSTRAINT "google_ads_geo_exclusion_queue_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_queue"
    ADD CONSTRAINT "google_ads_geo_exclusion_queue_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_geo_exclusion_settings"
    ADD CONSTRAINT "google_ads_geo_exclusion_settings_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_ip_exclusion_audit"
    ADD CONSTRAINT "google_ads_ip_exclusion_audit_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."google_ads_ip_exclusion_audit"
    ADD CONSTRAINT "google_ads_ip_exclusion_audit_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_oauth_connections"
    ADD CONSTRAINT "google_ads_oauth_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_oauth_connections"
    ADD CONSTRAINT "google_ads_oauth_connections_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_oauth_states"
    ADD CONSTRAINT "google_ads_oauth_states_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_oauth_states"
    ADD CONSTRAINT "google_ads_oauth_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."google_ads_oauth_states"
    ADD CONSTRAINT "google_ads_oauth_states_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."landing_page_submissions"
    ADD CONSTRAINT "landing_page_submissions_crm_lead_id_fkey" FOREIGN KEY ("crm_lead_id") REFERENCES "public"."crm_leads"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."landing_page_submissions"
    ADD CONSTRAINT "landing_page_submissions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "public"."landing_pages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."landing_page_submissions"
    ADD CONSTRAINT "landing_page_submissions_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."landing_pages"
    ADD CONSTRAINT "landing_pages_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."landing_pages"
    ADD CONSTRAINT "landing_pages_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."landing_pages"
    ADD CONSTRAINT "landing_pages_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_settings"
    ADD CONSTRAINT "platform_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."session_replay_chunks"
    ADD CONSTRAINT "session_replay_chunks_recording_id_fkey" FOREIGN KEY ("recording_id") REFERENCES "public"."session_replay_recordings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_google_ads_accounts"
    ADD CONSTRAINT "site_google_ads_accounts_google_ads_customer_id_fkey" FOREIGN KEY ("google_ads_customer_id") REFERENCES "public"."google_ads_customers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_google_ads_accounts"
    ADD CONSTRAINT "site_google_ads_accounts_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_landing_settings"
    ADD CONSTRAINT "site_landing_settings_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."site_landing_settings"
    ADD CONSTRAINT "site_landing_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."site_usage_monthly"
    ADD CONSTRAINT "site_usage_monthly_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."subscription_admin_audit"
    ADD CONSTRAINT "subscription_admin_audit_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_admin_audit"
    ADD CONSTRAINT "subscription_admin_audit_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_admin_audit"
    ADD CONSTRAINT "subscription_admin_audit_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_admin_audit"
    ADD CONSTRAINT "subscription_admin_audit_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."subscription_payments"
    ADD CONSTRAINT "subscription_payments_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_payments"
    ADD CONSTRAINT "subscription_payments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."subscription_requests"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_payments"
    ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_payments"
    ADD CONSTRAINT "subscription_payments_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."subscription_requests"
    ADD CONSTRAINT "subscription_requests_handled_by_fkey" FOREIGN KEY ("handled_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscription_requests"
    ADD CONSTRAINT "subscription_requests_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."subscription_requests"
    ADD CONSTRAINT "subscription_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."subscription_requests"
    ADD CONSTRAINT "subscription_requests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_activated_by_fkey" FOREIGN KEY ("activated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tracking_diagnostics"
    ADD CONSTRAINT "tracking_diagnostics_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."visit_events"
    ADD CONSTRAINT "visit_events_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."visitor_favorites"
    ADD CONSTRAINT "visitor_favorites_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."visitor_presence"
    ADD CONSTRAINT "visitor_presence_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."visits"
    ADD CONSTRAINT "visits_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."workspace_members"
    ADD CONSTRAINT "workspace_members_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."workspace_members"
    ADD CONSTRAINT "workspace_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."workspace_members"
    ADD CONSTRAINT "workspace_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."workspaces"
    ADD CONSTRAINT "workspaces_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE "private"."analytics_admins" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."presence_rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."tracking_rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ai_visitor_reviews" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."click_quality_reports" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."crm_lead_activities" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."crm_leads" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_account_change_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_customers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_geo_exclusion_queue" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_geo_exclusion_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_ip_exclusion_audit" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_oauth_connections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."google_ads_oauth_states" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ip_geo_cache" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."landing_page_submissions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."landing_pages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "nexora_ai_reviews_insert" ON "public"."ai_visitor_reviews" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("reviewer_user_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "nexora_ai_reviews_read" ON "public"."ai_visitor_reviews" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_click_quality_reports_insert" ON "public"."click_quality_reports" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("generated_by" = "auth"."uid"())));



CREATE POLICY "nexora_click_quality_reports_read" ON "public"."click_quality_reports" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_crm_activities_insert" ON "public"."crm_lead_activities" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."crm_leads" "lead"
  WHERE (("lead"."id" = "crm_lead_activities"."lead_id") AND ("lead"."site_id" = "crm_lead_activities"."site_id"))))));



CREATE POLICY "nexora_crm_activities_read" ON "public"."crm_lead_activities" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_crm_leads_insert" ON "public"."crm_leads" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("created_by" = "auth"."uid"()) AND ("updated_by" = "auth"."uid"())));



CREATE POLICY "nexora_crm_leads_read" ON "public"."crm_leads" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_crm_leads_update" ON "public"."crm_leads" FOR UPDATE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]))) WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("updated_by" = "auth"."uid"())));



CREATE POLICY "nexora_geo_queue_read" ON "public"."google_ads_geo_exclusion_queue" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_geo_settings_delete" ON "public"."google_ads_geo_exclusion_settings" FOR DELETE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_geo_settings_insert" ON "public"."google_ads_geo_exclusion_settings" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"]) AND ("created_by_user_id" = "auth"."uid"()) AND ("updated_by_user_id" = "auth"."uid"())));



CREATE POLICY "nexora_geo_settings_read" ON "public"."google_ads_geo_exclusion_settings" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_geo_settings_update" ON "public"."google_ads_geo_exclusion_settings" FOR UPDATE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"]) AND ("updated_by_user_id" = "auth"."uid"())));



CREATE POLICY "nexora_google_ads_change_requests_read" ON "public"."google_ads_account_change_requests" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."is_workspace_member"("workspace_id", ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_google_ads_connections_read" ON "public"."google_ads_oauth_connections" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("workspace_id") OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_google_ads_customers_read" ON "public"."google_ads_customers" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."google_ads_oauth_connections" "c"
  WHERE (("c"."id" = "google_ads_customers"."connection_id") AND ("public"."is_workspace_member"("c"."workspace_id") OR "public"."is_platform_admin"())))));



CREATE POLICY "nexora_ip_audit_read" ON "public"."google_ads_ip_exclusion_audit" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_landing_pages_delete" ON "public"."landing_pages" FOR DELETE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_landing_pages_insert" ON "public"."landing_pages" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("created_by" = "auth"."uid"()) AND ("updated_by" = "auth"."uid"())));



CREATE POLICY "nexora_landing_pages_read" ON "public"."landing_pages" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_landing_pages_update" ON "public"."landing_pages" FOR UPDATE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]))) WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("updated_by" = "auth"."uid"())));



CREATE POLICY "nexora_landing_submissions_read" ON "public"."landing_page_submissions" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_members_admin_all" ON "public"."workspace_members" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_members_read" ON "public"."workspace_members" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("workspace_id") OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_payments_admin_all" ON "public"."subscription_payments" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_payments_read" ON "public"."subscription_payments" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("workspace_id", ARRAY['owner'::"text", 'admin'::"text"]) OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_plans_admin_all" ON "public"."plans" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_plans_member_private_read" ON "public"."plans" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR (EXISTS ( SELECT 1
   FROM "public"."subscriptions" "s"
  WHERE (("s"."plan_id" = "plans"."id") AND "public"."is_workspace_member"("s"."workspace_id"))))));



CREATE POLICY "nexora_plans_public_read" ON "public"."plans" FOR SELECT TO "authenticated", "anon" USING (("is_active" AND "is_public"));



CREATE POLICY "nexora_platform_public_settings_read" ON "public"."platform_settings" FOR SELECT TO "authenticated", "anon" USING (("setting_key" = 'support_whatsapp'::"text"));



CREATE POLICY "nexora_platform_settings_admin_all" ON "public"."platform_settings" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_presence_read" ON "public"."visitor_presence" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_replay_chunks_read" ON "public"."session_replay_chunks" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."session_replay_recordings" "r"
  WHERE (("r"."id" = "session_replay_chunks"."recording_id") AND "public"."has_active_site_analytics_access"("r"."site_id")))));



CREATE POLICY "nexora_replay_recordings_read" ON "public"."session_replay_recordings" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_requests_admin_all" ON "public"."subscription_requests" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_requests_read" ON "public"."subscription_requests" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("workspace_id", ARRAY['owner'::"text", 'admin'::"text"]) OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_site_google_ads_manage" ON "public"."site_google_ads_accounts" TO "authenticated" USING (("public"."is_platform_admin"() OR "public"."is_workspace_member"(( SELECT "s"."workspace_id"
   FROM "public"."sites" "s"
  WHERE ("s"."id" = "site_google_ads_accounts"."site_id")), ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK (("public"."is_platform_admin"() OR "public"."is_workspace_member"(( SELECT "s"."workspace_id"
   FROM "public"."sites" "s"
  WHERE ("s"."id" = "site_google_ads_accounts"."site_id")), ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_site_google_ads_read" ON "public"."site_google_ads_accounts" FOR SELECT TO "authenticated" USING ("public"."has_site_access"("site_id"));



CREATE POLICY "nexora_site_landing_settings_admin_read" ON "public"."site_landing_settings" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_site_landing_settings_admin_write" ON "public"."site_landing_settings" TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"]))) WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text"])));



CREATE POLICY "nexora_site_usage_read" ON "public"."site_usage_monthly" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_sites_admin_all" ON "public"."sites" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_sites_read" ON "public"."sites" FOR SELECT TO "authenticated" USING ("public"."has_site_access"("id"));



CREATE POLICY "nexora_subscription_admin_audit_read" ON "public"."subscription_admin_audit" FOR SELECT TO "authenticated" USING ("public"."is_platform_admin"());



CREATE POLICY "nexora_subscription_audit_admin_read" ON "public"."subscription_admin_audit" FOR SELECT TO "authenticated" USING ("public"."is_platform_admin"());



CREATE POLICY "nexora_subscriptions_admin_all" ON "public"."subscriptions" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_subscriptions_read" ON "public"."subscriptions" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("workspace_id") OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_tracking_diagnostics_read" ON "public"."tracking_diagnostics" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"])));



CREATE POLICY "nexora_visit_events_read" ON "public"."visit_events" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_visitor_favorites_delete" ON "public"."visitor_favorites" FOR DELETE TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("user_id" = "auth"."uid"())));



CREATE POLICY "nexora_visitor_favorites_insert" ON "public"."visitor_favorites" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_active_site_analytics_access"("site_id") AND "public"."has_site_role"("site_id", ARRAY['owner'::"text", 'admin'::"text", 'analyst'::"text"]) AND ("user_id" = "auth"."uid"())));



CREATE POLICY "nexora_visitor_favorites_read" ON "public"."visitor_favorites" FOR SELECT TO "authenticated" USING (("public"."has_active_site_analytics_access"("site_id") AND ("user_id" = "auth"."uid"())));



CREATE POLICY "nexora_visits_read" ON "public"."visits" FOR SELECT TO "authenticated" USING ("public"."has_active_site_analytics_access"("site_id"));



CREATE POLICY "nexora_workspace_admin_all" ON "public"."workspaces" TO "authenticated" USING ("public"."is_platform_admin"()) WITH CHECK ("public"."is_platform_admin"());



CREATE POLICY "nexora_workspace_read" ON "public"."workspaces" FOR SELECT TO "authenticated" USING (("public"."is_workspace_member"("id") OR "public"."is_platform_admin"()));



CREATE POLICY "nexora_workspace_update" ON "public"."workspaces" FOR UPDATE TO "authenticated" USING (("public"."is_workspace_member"("id", ARRAY['owner'::"text", 'admin'::"text"]) OR "public"."is_platform_admin"())) WITH CHECK (("public"."is_workspace_member"("id", ARRAY['owner'::"text", 'admin'::"text"]) OR "public"."is_platform_admin"()));



ALTER TABLE "public"."plans" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."session_replay_chunks" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."session_replay_recordings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_google_ads_accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_landing_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_usage_monthly" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscription_admin_audit" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscription_payments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscription_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscriptions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tracking_diagnostics" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."visit_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."visitor_favorites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."visitor_presence" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."visits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."workspace_members" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."workspaces" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."subscription_requests";






SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;



GRANT USAGE ON SCHEMA "private" TO "service_role";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";











































































































































































SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;



SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;



SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION "postgres";
RESET SESSION AUTHORIZATION;






REVOKE ALL ON FUNCTION "public"."admin_approve_subscription_request"("p_request_id" "uuid", "p_duration_days" integer, "p_payment_reference" "text", "p_admin_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_approve_subscription_request"("p_request_id" "uuid", "p_duration_days" integer, "p_payment_reference" "text", "p_admin_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_archive_subscription_audit"("p_audit_ids" "uuid"[], "p_archive_all" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_archive_subscription_audit"("p_audit_ids" "uuid"[], "p_archive_all" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_reject_subscription_request"("p_request_id" "uuid", "p_admin_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reject_subscription_request"("p_request_id" "uuid", "p_admin_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_restore_subscription_audit"("p_audit_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_restore_subscription_audit"("p_audit_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_review_google_ads_account_change"("p_request_id" "uuid", "p_approve" boolean, "p_admin_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_review_google_ads_account_change"("p_request_id" "uuid", "p_approve" boolean, "p_admin_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_platform_setting"("p_setting_key" "text", "p_setting_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_platform_setting"("p_setting_key" "text", "p_setting_value" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_workspace_status"("p_workspace_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_workspace_status"("p_workspace_id" "uuid", "p_status" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_workspaces_status"("p_workspace_ids" "uuid"[], "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_workspaces_status"("p_workspace_ids" "uuid"[], "p_status" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_update_subscription"("p_subscription_id" "uuid", "p_plan_id" "uuid", "p_status" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_limits_override" "jsonb", "p_features_override" "jsonb", "p_admin_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_subscription"("p_subscription_id" "uuid", "p_plan_id" "uuid", "p_status" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_limits_override" "jsonb", "p_features_override" "jsonb", "p_admin_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."can_access_site_dashboard"("p_site_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_access_site_dashboard"("p_site_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."consume_presence_quota"("p_ip" "inet", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_presence_quota"("p_ip" "inet", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_site_monthly_events"("p_site_id" "uuid", "p_amount" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_site_monthly_events"("p_site_id" "uuid", "p_amount" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_tracking_quota"("p_ip" "inet", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_tracking_quota"("p_ip" "inet", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_workspace_site"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text", "p_site_key_hash" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."create_workspace_site_secure"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_workspace_site_secure"("p_workspace_id" "uuid", "p_name" "text", "p_domain" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."ensure_site_landing_tracking_key"("p_site_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ensure_site_landing_tracking_key"("p_site_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_google_ads_refresh_token"("p_secret_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_google_ads_refresh_token"("p_secret_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_workspaces"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_workspaces"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_platform_support_whatsapp"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_platform_support_whatsapp"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_tracking_site_by_key"("p_site_key_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_tracking_site_by_key"("p_site_key_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_visitor_click_counts"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_visitor_click_counts"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."google_ads_vault_read_secret"("p_secret_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."google_ads_vault_read_secret"("p_secret_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."google_ads_vault_store_secret"("p_secret" "text", "p_name" "text", "p_description" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."google_ads_vault_store_secret"("p_secret" "text", "p_name" "text", "p_description" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_nexora_user"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."has_active_site_analytics_access"("p_site_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_active_site_analytics_access"("p_site_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."has_site_access"("p_site_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_site_access"("p_site_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."has_site_role"("p_site_id" "uuid", "p_roles" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_site_role"("p_site_id" "uuid", "p_roles" "text"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_platform_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_visitor_dashboard_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_visitor_dashboard_admin"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_workspace_member"("p_workspace_id" "uuid", "p_roles" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_workspace_member"("p_workspace_id" "uuid", "p_roles" "text"[]) TO "authenticated";



GRANT SELECT ON TABLE "public"."google_ads_geo_exclusion_queue" TO "authenticated";
GRANT ALL ON TABLE "public"."google_ads_geo_exclusion_queue" TO "service_role";



REVOKE ALL ON FUNCTION "public"."nexora_claim_geo_exclusion_jobs"("p_limit" integer, "p_visit_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."nexora_claim_geo_exclusion_jobs"("p_limit" integer, "p_visit_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."nexora_enqueue_geo_visit"("p_visit_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."nexora_enqueue_geo_visit"("p_visit_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."nexora_landing_page_analytics"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."nexora_landing_page_analytics"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."nexora_site_analytics_summary"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."nexora_site_analytics_summary"("p_site_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."record_nexora_tracking_diagnostic"("p_site_id" "uuid", "p_component" "text", "p_error_code" "text", "p_page_path" "text", "p_http_status" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_nexora_tracking_diagnostic"("p_site_id" "uuid", "p_component" "text", "p_error_code" "text", "p_page_path" "text", "p_http_status" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."rename_workspace_site"("p_site_id" "uuid", "p_new_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rename_workspace_site"("p_site_id" "uuid", "p_new_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."request_google_ads_account_change"("p_site_id" "uuid", "p_customer_id" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_google_ads_account_change"("p_site_id" "uuid", "p_customer_id" "text", "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."request_workspace_plan"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_workspace_plan"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."request_workspace_plan_upgrade"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_workspace_plan_upgrade"("p_workspace_id" "uuid", "p_plan_code" "text", "p_contact_phone" "text", "p_customer_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."rotate_workspace_site_key"("p_site_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rotate_workspace_site_key"("p_site_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_site_google_ads_primary_account"("p_site_id" "uuid", "p_google_ads_customer_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_site_google_ads_primary_account"("p_site_id" "uuid", "p_google_ads_customer_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."store_google_ads_refresh_token"("p_connection_id" "uuid", "p_refresh_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."store_google_ads_refresh_token"("p_connection_id" "uuid", "p_refresh_token" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."store_google_ads_refresh_token"("p_secret" "text", "p_name" "text", "p_description" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."store_google_ads_refresh_token"("p_secret" "text", "p_name" "text", "p_description" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_nexora_landing_page_lead"("p_page_id" "uuid", "p_request_hash" "text", "p_full_name" "text", "p_phone" "text", "p_email" "text", "p_details" "text", "p_visitor_id" "text", "p_consent" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_nexora_landing_page_lead"("p_page_id" "uuid", "p_request_hash" "text", "p_full_name" "text", "p_phone" "text", "p_email" "text", "p_details" "text", "p_visitor_id" "text", "p_consent" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."touch_updated_at"() FROM PUBLIC;






























GRANT ALL ON TABLE "private"."presence_rate_limits" TO "service_role";



GRANT ALL ON TABLE "private"."tracking_rate_limits" TO "service_role";



GRANT ALL ON TABLE "public"."ai_visitor_reviews" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."ai_visitor_reviews" TO "authenticated";



GRANT SELECT,INSERT ON TABLE "public"."click_quality_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."click_quality_reports" TO "service_role";



GRANT SELECT,INSERT ON TABLE "public"."crm_lead_activities" TO "authenticated";
GRANT ALL ON TABLE "public"."crm_lead_activities" TO "service_role";



GRANT SELECT,INSERT,UPDATE ON TABLE "public"."crm_leads" TO "authenticated";
GRANT ALL ON TABLE "public"."crm_leads" TO "service_role";



GRANT ALL ON TABLE "public"."google_ads_account_change_requests" TO "service_role";
GRANT SELECT ON TABLE "public"."google_ads_account_change_requests" TO "authenticated";



GRANT ALL ON TABLE "public"."google_ads_customers" TO "service_role";
GRANT SELECT ON TABLE "public"."google_ads_customers" TO "authenticated";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."google_ads_geo_exclusion_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."google_ads_geo_exclusion_settings" TO "service_role";



GRANT ALL ON TABLE "public"."google_ads_ip_exclusion_audit" TO "service_role";
GRANT SELECT ON TABLE "public"."google_ads_ip_exclusion_audit" TO "authenticated";



GRANT ALL ON TABLE "public"."google_ads_oauth_connections" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("google_email") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("granted_scopes") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("connection_status") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT SELECT("workspace_id") ON TABLE "public"."google_ads_oauth_connections" TO "authenticated";



GRANT ALL ON TABLE "public"."google_ads_oauth_states" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."visit_events" TO "service_role";
GRANT SELECT ON TABLE "public"."visit_events" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."visits" TO "service_role";
GRANT SELECT ON TABLE "public"."visits" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."ip_activity_summary" TO "service_role";
GRANT SELECT ON TABLE "public"."ip_activity_summary" TO "authenticated";



GRANT ALL ON TABLE "public"."ip_geo_cache" TO "service_role";



GRANT SELECT ON TABLE "public"."landing_page_submissions" TO "authenticated";
GRANT ALL ON TABLE "public"."landing_page_submissions" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."landing_pages" TO "authenticated";
GRANT ALL ON TABLE "public"."landing_pages" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_ip_activity_summary_by_site" TO "service_role";
GRANT SELECT ON TABLE "public"."nexora_ip_activity_summary_by_site" TO "authenticated";



GRANT SELECT ON TABLE "public"."nexora_ip_activity_summary_by_site_v2" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_ip_activity_summary_by_site_v2" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_session_activity_summary_by_site" TO "service_role";
GRANT SELECT ON TABLE "public"."nexora_session_activity_summary_by_site" TO "authenticated";



GRANT SELECT ON TABLE "public"."nexora_session_activity_summary_by_site_v2" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_session_activity_summary_by_site_v2" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_visitor_activity_timeline_by_site" TO "service_role";
GRANT SELECT ON TABLE "public"."nexora_visitor_activity_timeline_by_site" TO "authenticated";



GRANT SELECT ON TABLE "public"."nexora_visitor_activity_timeline_by_site_v2" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_visitor_activity_timeline_by_site_v2" TO "service_role";



GRANT ALL ON TABLE "public"."visitor_presence" TO "service_role";
GRANT SELECT ON TABLE "public"."visitor_presence" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_visitor_profiles_by_site" TO "service_role";
GRANT SELECT ON TABLE "public"."nexora_visitor_profiles_by_site" TO "authenticated";



GRANT SELECT ON TABLE "public"."nexora_visitor_profiles_by_site_v2" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."nexora_visitor_profiles_by_site_v2" TO "service_role";



GRANT SELECT ON TABLE "public"."plans" TO "anon";
GRANT SELECT ON TABLE "public"."plans" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."plans" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."platform_settings" TO "service_role";



GRANT SELECT("setting_key") ON TABLE "public"."platform_settings" TO "anon";
GRANT SELECT("setting_key"),INSERT("setting_key") ON TABLE "public"."platform_settings" TO "authenticated";



GRANT SELECT("setting_value") ON TABLE "public"."platform_settings" TO "anon";
GRANT SELECT("setting_value"),INSERT("setting_value"),UPDATE("setting_value") ON TABLE "public"."platform_settings" TO "authenticated";



GRANT INSERT("updated_by"),UPDATE("updated_by") ON TABLE "public"."platform_settings" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."platform_settings" TO "anon";
GRANT SELECT("updated_at"),INSERT("updated_at"),UPDATE("updated_at") ON TABLE "public"."platform_settings" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."session_activity_summary" TO "service_role";
GRANT SELECT ON TABLE "public"."session_activity_summary" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."session_replay_chunks" TO "service_role";
GRANT SELECT ON TABLE "public"."session_replay_chunks" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."session_replay_recordings" TO "service_role";
GRANT SELECT ON TABLE "public"."session_replay_recordings" TO "authenticated";



GRANT ALL ON TABLE "public"."site_google_ads_accounts" TO "service_role";
GRANT SELECT ON TABLE "public"."site_google_ads_accounts" TO "authenticated";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."site_landing_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."site_landing_settings" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."site_usage_monthly" TO "service_role";
GRANT SELECT ON TABLE "public"."site_usage_monthly" TO "authenticated";



GRANT ALL ON TABLE "public"."sites" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("name") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("base_url") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("domain") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("is_active") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("workspace_id") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("domain_verified_at") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("tracking_status") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("tracking_key_issued") ON TABLE "public"."sites" TO "authenticated";



GRANT SELECT("session_replay_enabled") ON TABLE "public"."sites" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscription_admin_audit" TO "service_role";
GRANT SELECT ON TABLE "public"."subscription_admin_audit" TO "authenticated";



GRANT SELECT ON TABLE "public"."subscription_payments" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscription_payments" TO "service_role";



GRANT SELECT ON TABLE "public"."subscription_requests" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscription_requests" TO "service_role";



GRANT SELECT ON TABLE "public"."subscriptions" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."subscriptions" TO "service_role";



GRANT SELECT ON TABLE "public"."tracking_diagnostics" TO "authenticated";
GRANT ALL ON TABLE "public"."tracking_diagnostics" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."visitor_activity_timeline" TO "service_role";
GRANT SELECT ON TABLE "public"."visitor_activity_timeline" TO "authenticated";



GRANT SELECT,INSERT,DELETE ON TABLE "public"."visitor_favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."visitor_favorites" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."visitor_profiles" TO "service_role";
GRANT SELECT ON TABLE "public"."visitor_profiles" TO "authenticated";



GRANT SELECT ON TABLE "public"."workspace_members" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."workspace_members" TO "service_role";



GRANT SELECT ON TABLE "public"."workspaces" TO "authenticated";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."workspaces" TO "service_role";



GRANT UPDATE("name") ON TABLE "public"."workspaces" TO "authenticated";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "service_role";































