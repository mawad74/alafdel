# NEXORA — Project Package & Competitor Intelligence

**Package date:** 2027-01-02  
**Supabase project:** `pdyrubccrwjgybhjdtzn`  
**New release area:** Competitor Intelligence (additive)

NEXORA is a multi-tenant website analytics and Google Ads operations platform. Customers work inside workspaces; sites are attached to a workspace; analytics and advertising connections are scoped to the selected site. The new Competitor Intelligence module adds a separate evidence store and Edge Function without modifying the existing tracker, session replay, Google Ads campaign operations, OAuth connections, or theme system.

## What's in this package

- `nexora/` — customer portal, dashboard, workspace/site navigation, visitor intelligence, session replay views, landing-page builder, admin views, and static dashboard assets.
- `assets/`, `index.html`, `privacy-policy.html`, `api/` — the public-facing site and API route assets found in the uploaded website archive.
- `supabase/functions/` — 15 Edge Functions: the 14 functions recovered from the companion backup plus `nexora-competitor-intelligence`.
- `supabase/migrations/` — the three additive migrations for Competitor Intelligence that were applied to the connected Supabase project.
- `supabase/schema.snapshot.sql` — schema-only snapshot extracted from the supplied backup. It is a reference, **not a migration**.
- `supabase/verify/NEXORA-COMPETITOR-INTELLIGENCE-VERIFY.sql` — read-only checks for the new tables, RLS, helper functions, and policies.
- `docs/` — Arabic project and feature analysis, deployment state, and known gaps.
- `tests/` — existing integrity tests plus Competitor Intelligence regression checks.

The backup included a `data.sql` containing production rows. It is intentionally **not included** in this package. No `.env` or service/secret key is included.

## Current architecture

1. Supabase Auth identifies the user.
2. Each customer operates inside an authorized workspace; sites belong to workspaces.
3. The site selector in the dashboard identifies the current site, while backend membership/subscription checks authorize access.
4. The site installs one tracking snippet. The same site identity is reused across its pages and path-based landing pages.
5. Tracking, visitor profiles, visit events, replay chunks, Google Ads insights and landing-page data are kept site-scoped.
6. Competitor records and evidence are now also site/workspace-scoped, but stored in two new tables that do not write into tracking tables.

## Competitor Intelligence

The page is available in the dashboard navigation as **تحليل المنافسين**. It contains:

- Competitor registration using a public HTTPS website or landing-page URL.
- A first-page public website audit: SEO title/description, H1/H2 content, mobile viewport, phone/WhatsApp links, forms, structured data, visible offers/prices, contact actions and trust signals.
- A like-for-like comparison against the current site's public page, with a checklist score and observable gaps. This score is a NEXORA checklist, **not** Google Ads Quality Score.
- Google Ads Auction Insights CSV import, matched to saved competitor domains.
- A link to Google's Ads Transparency Center for checking public ad creatives and advertisers.
- A link to Keyword Planner for market keyword ideas, historical search metrics and bid estimates.
- A manual evidence log for search terms, location observations, ad headlines, visible prices/offers and source links.

**Important data boundary:** a public website scan cannot reveal the advertiser's actual daily budget, CPC, bid strategy, exact targeted-keyword list, radius/geo-target settings or conversion performance. Visible page text and a manually observed search term must never be presented as confirmed Google Ads targeting. Auction Insights is the reliable Google Ads comparison input available from the customer's own account; it reports relative auction metrics, not a competitor's account settings.

The current automatic crawler scans the URL supplied for the competitor and the current site's base URL (one page per site per scan). Deep crawling of multiple service pages, recurring snapshots, creative history and automated alerts are roadmap items, not completed capabilities in this release.

## Current live Supabase state (verified 2027-01-02)

- The 14 pre-existing Edge Functions were active before this change; the `nexora-competitor-intelligence` function is **ACTIVE**, version 8, with `verify_jwt = true`; the existing `google-ads-campaign-report` function is **ACTIVE**, version 9, and validates the user JWT inside the function (its gateway setting remains `verify_jwt = false`).
- The four competitor-intelligence migrations are recorded in the live history as `20270102065358`, `20270102065730`, `20270102070250` and `20270102141133`.
- `public.nexora_competitors`, `public.nexora_competitor_scans`, and `public.nexora_competitor_searches` exist and have Row Level Security enabled.
- The competitor registry has four RLS policies; the evidence/scans table has two; the local-search history table has one read policy. Authenticated clients have SELECT-only access to the new search table; write grants are revoked. The API checks the authenticated user, active site/workspace subscription access and site role before using its service-role database access. The competitor function reads `SUPABASE_PUBLISHABLE_KEYS` with legacy compatibility and uses the existing service-role secret. Local SERP retrieval also requires `SERPAPI_API_KEY`, which must be present in Supabase Edge Function Secrets before embedded results can load.
- The search-report function was extended only to read Google Ads impression-share metrics. Tracking and theme functions/files were not changed.

The static dashboard files are included in this ZIP but have **not** been published to Vercel/GitHub by this task. Deploy the web package to the existing website host after reviewing the changed files. The live Supabase backend is ready; the new page appears in the online dashboard only after the frontend release is published.

## Security and data handling

- New database records are isolated by `site_id` and `workspace_id`.
- Read access requires active site analytics access. Insert/update access uses existing `owner`/`admin`/`analyst` role checks; archiving/deletion is owner/admin only.
- Anonymous access is revoked on the two new tables.
- The Edge Function requires a JWT, revalidates the user's session, and checks the existing authorization RPCs.
- Public-site scanning accepts HTTPS only, rejects obvious local/private hosts, resolves DNS before fetching, refuses redirects, limits response bytes and uses request timeouts. DNS checks are not IP-pinned to the final outbound connection; treat public URL fetching as a security area for continued review.
- HTML extraction is heuristic and reads server-delivered HTML. JavaScript-rendered sections or content hidden behind login may not be detected.
- No tracking JavaScript, theme CSS, dark/light mode code, Google Ads campaign settings, or OAuth tokens are written by this feature.

## Source archive discrepancies

The uploaded website archive's README/manifests referred to historical migration scripts, WordPress/Vercel connector ZIPs and deployment scripts that were not physically present in the uploaded archive. The companion Supabase backup supplied 14 Edge Function sources, `schema.sql` and `data.sql`; this package restores the 14 function files into the standard `supabase/functions/<function>/index.ts` layout and includes the schema snapshot. It deliberately does not invent missing historical migration source or missing plugin archives. The live database's migration history remains authoritative for already-applied changes.

## QA

Run the local tests from the project root:

```powershell
node --check .\nexora\assets\js\dashboard.js
node .\tests\competitor-intelligence.test.js
node .\tests\core-integrity.test.js
python .\tests\run-release-qa.py
```

The release QA currently passes 64/64 local static/unit checks. It does not replace an authenticated end-to-end test using a real site account and a public test domain.

## Key files changed

- `nexora/dashboard.html`
- `nexora/assets/js/dashboard.js`
- `nexora/assets/css/competitor-intelligence.css` (new, scoped to the new page)
- `supabase/functions/nexora-competitor-intelligence/index.ts` (new)
- `supabase/migrations/20270102065358_nexora_competitor_intelligence.sql` (new)
- `supabase/migrations/20270102065730_nexora_competitor_rls_initplan_optimization.sql` (new)
- `supabase/migrations/20270102070250_nexora_competitor_api_mutation_guard.sql` (new)

The tracking scripts and theme files are expected to remain byte-for-byte identical to the source archive; the release QA report records the comparison.

## Further reading

- `docs/NEXORA-PROJECT-ANALYSIS-AR.md`
- `docs/NEXORA-COMPETITOR-INTELLIGENCE-AR.md`
- `docs/DEPLOY-COMPETITOR-INTELLIGENCE-AR.md`

## بحث المنافسين حسب الإحداثيات

تتضمن صفحة تحليل المنافسين بحثًا محليًا حسب دبوس الخريطة والإحداثيات وعبارة الخدمة والدولة واللغة والجهاز. تظهر نتائج الإعلانات والنتائج الطبيعية داخل NEXORA، ويمكن ربط أي نطاق بملف المنافس وإجراء فحص الموقع. البحث المدمج يحتاج السر `SERPAPI_API_KEY` في Supabase Edge Functions؛ راجع `docs/NEXORA-LOCAL-SEARCH-SETUP-AR.md`. أضيف أيضًا إلى تقرير Google Ads مؤشرات خسارة الظهور بسبب الميزانية وAd Rank لحساب العميل نفسه.

لا تُكشف ميزانية المنافس أو CPC الخاص به من نتائج البحث العامة، ولا تقوم الميزة بتعديل الحملات.
