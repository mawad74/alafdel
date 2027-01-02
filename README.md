# NEXORA — Multi-Tenant Foundation

**Release:** `2027-01-02-nexora-multitenant-foundation-v1`  
**Supabase project:** `pdyrubccrwjgybhjdtzn`

NEXORA is organized as a multi-tenant platform: each customer account works inside a workspace, each workspace owns its sites, every site receives its own tracking key, and analytics/Google Ads/landing pages are scoped to that site and workspace.

## Project structure

- `nexora/` — customer portal, workspace switcher, dashboard, visitor intelligence, session replay, landing-page builder, and admin console.
- `nexora/assets/js/tracker.js` — the one-time site tracker loaded by the customer embed snippet.
- `nexora/assets/js/session-replay.js` — optional site-scoped replay client, loaded only when the site's subscription and settings enable it.
- `supabase/functions/` — 14 Edge Functions for tracking, replay, landing pages, Google Ads, and queued geographic exclusions.
- `supabase/schema.snapshot.sql` — schema-only snapshot from the uploaded Jan 2 backup; reference only, never execute as a migration.
- `supabase/migrations/20270102031500_nexora_saas_foundation_followup.sql` — the reviewed migration for signup workspace provisioning/backfill and the eight landing templates.
- `supabase/verify/NEXORA-SAAS-FOUNDATION-VERIFY.sql` — read-only post-migration checks.
- `wordpress/` and `downloads/nexora-path-pages.zip` — actual WordPress path-pages plugin.
- `downloads/nexora-vercel-path-connector.zip` — Vercel API proxy and rewrite connector.
- `scripts/` — guarded deployment and database migration helpers.
- `tests/` — source integrity, tenant isolation, visitor intelligence, click-quality evidence, and release QA.

## Multi-tenant model

1. A user signs up through Supabase Auth.
2. The signup trigger creates a workspace and owner membership (migration included; must be applied to the live project).
3. The portal loads only workspaces returned by the authenticated `get_my_workspaces()` RPC. A user can switch between workspaces they belong to; the chosen workspace is remembered per account in that browser.
4. Sites are created with `create_workspace_site_secure` under the current workspace. Each site gets a unique key.
5. The customer installs one NEXORA script snippet per site. The same key works across the site's pages and its path-based landing pages.
6. The tracking function resolves the key to the matching active site, verifies the request Origin against that site's registered domain, and writes records with the resolved `site_id`.
7. Dashboard, Google Ads, replay, CRM-related signals, and landing-page queries remain site/workspace scoped and protected by RLS and role checks.

## Included customer capabilities

- Multiple workspaces per user, with a workspace switcher.
- Multiple sites under the current workspace, each with separate identity and data.
- One-time tracking snippet and live connection status.
- Visitors, sessions, events, device/source attribution, conversion intent, and explainable `rules-v4.0` visitor scoring.
- Session replay only when the site's plan and `session_replay_enabled` setting allow it. Input values are masked; forms are not wholesale-blocked so clicks/focus/submit interactions can be inspected. Sensitive routes and explicitly marked private blocks are excluded.
- Google Ads OAuth per site/workspace, campaign reports, search insights, manual IP exclusion, and queued geo exclusion. Google Ads API requests use API v26, current as of this release.
- Path-based landing pages on the existing domain, eight templates, reorderable sections, service-based image choices, phone/WhatsApp actions, SEO fields, campaign association, and per-page/site reporting.
- WordPress path-pages plugin and Vercel path connector downloads.
- Platform admin view for customer workspaces, sites, subscription requests, subscriptions/limits, Google Ads account-change requests, and subscription audit history. Admin can pause/reactivate a site without deleting its stored history.

## Security and data boundaries

- The uploaded schema snapshot contains 36 tables and 57 RLS policies. All 36 tables in this snapshot have RLS enabled. This is a static review of the backup, not a live production verification.
- Browser code uses public/publishable configuration only. Never place Supabase service/secret keys, Google OAuth client secrets, OAuth refresh tokens, or Vault credentials in frontend files or Git.
- Google Ads endpoints enforce user JWT, workspace/site-role, subscription, and saved OAuth-connection checks. The site/customer mapping is not inferred from the browser.
- IP-based geo exclusion is approximate and must skip unknown/ambiguous locations; it cannot identify a device like a MAC address. Do not treat a geographic result as proof of identity.
- Phone/WhatsApp clicks and form-submit attempts are intent signals, not proof that a call connected, a message was delivered, or a sale occurred.
- `data.sql` from the backup is deliberately excluded from this repository/package because it contains private operational rows.

## Run local QA

Requirements: Python 3.11+, Node.js 18+, TypeScript, `beautifulsoup4`, and `tinycss2`.

```powershell
python -m pip install -r requirements-qa.txt
npm install --global typescript
python tests/run-release-qa.py
```

The current release QA checks JavaScript and TypeScript syntax (TypeScript transpilation only, not Deno type-check), CSS, HTML IDs/assets, TOML/JSON, schema/RLS markers, tenant isolation, integration ZIPs, and Node tests.

## Deployment

Read `DEPLOY-STEPS-AR.md` before publishing. The safe order is:

1. Back up the live Supabase project.
2. Preview and review the single migration with `scripts/apply-saas-foundation-migration.ps1`.
3. Deploy Edge Functions with `scripts/deploy-functions.ps1`.
4. Deploy the website repo to Vercel.
5. Run `supabase/verify/NEXORA-SAAS-FOUNDATION-VERIFY.sql` and end-to-end tests.

No script runs automatically in the background. The deployment and migration helpers ask for explicit confirmation. Do not execute `schema.snapshot.sql` or import the source `data.sql` into production.
