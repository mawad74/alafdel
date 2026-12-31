# NEXORA + Al Afdal — Organized Static Project

Build: 20261231-quality-v5

## Project boundaries

- `index.html` and `privacy-policy.html` are the public Al Afdal website.
- `assets/alafdal/` contains only Al Afdal styles, scripts, and images.
- `nexora/` contains NEXORA portal, analytics dashboard, and its own CSS, JavaScript, and images.
- `nexora-portal.html` and `visitor-dashboard.html` are tiny compatibility redirects for old bookmarks. The real NEXORA pages are `nexora/portal.html` and `nexora/dashboard.html`.

## Theme

NEXORA starts in Dark Mode. Use the sun/moon control in the portal or dashboard to switch theme. The selected theme is stored in this browser using `localStorage` (`nexora-theme-preference`) and synchronizes across NEXORA tabs on the same browser.
- Light Mode v5 uses a soft sage/grey palette designed to reduce glare and keep text readable across portal, dashboard, visitors, sessions, visitor intelligence, Google Ads, cards, tables, and dialogs.
- NEXORA brand assets switch between dark and light logo variants based on the selected theme.
- Super Admin support WhatsApp number is loaded independently of customer workspace loading and saved through a restricted Supabase RPC.
- Customers with an active subscription can open the upgrade dialog, choose an available public plan, submit an upgrade request, and open WhatsApp with a pre-filled message. Super Admin sees the request in the request table and receives an in-app Realtime alert while logged in.
- Run `supabase/migrations/20261231_support_whatsapp_and_upgrade_requests.sql` once in Supabase SQL Editor before deploying the new frontend.
- Date range filters use one Arabic RTL calendar component across analytics, Super Admin workspaces, and subscription audit. The component preserves the original input IDs/values so existing filter and query logic stays intact. Includes Today, Last 7 days, Last 30 days, This month, and Previous month presets.

## Deploying this combined project

Deploy the repository root to Vercel as a static site. No build command is required. The main client website remains `index.html`; NEXORA is available under `/nexora/`.

## Moving NEXORA into its own domain/repository later

1. Copy the whole `nexora/` directory into the root of the new NEXORA repository. Its portal/dashboard pages and assets are self-contained in that folder.
2. In `nexora/assets/js/portal.js`, update `NEXORA_TRACKER_BASE` to the new NEXORA domain.
3. In the generated tracking snippet inside `portal.js`, change `/nexora/assets/js/tracker.js` to `/assets/js/tracker.js`.
4. In `nexora/assets/js/tracker.js`, change `/nexora/assets/js/session-replay.js` to `/assets/js/session-replay.js`.
5. Deploy the new repository root; `portal.html` is the customer portal and `dashboard.html` is the analytics page.

## Main files

- NEXORA theme controller: `nexora/assets/js/theme.js`
- NEXORA shared light theme: `nexora/assets/css/theme.css`
- Portal CSS/JS: `nexora/assets/css/portal.css`, `nexora/assets/js/portal.js`
- Dashboard CSS/JS: `nexora/assets/css/dashboard.css`, `nexora/assets/js/dashboard.js`
- Tracking scripts: `nexora/assets/js/tracker.js`, `nexora/assets/js/session-replay.js`
- Al Afdal site CSS/JS: `assets/alafdal/css/site.css`, `assets/alafdal/js/site.js`


## Reference Palette v12
- `nexora/assets/css/reference-palette-v12.css` applies the Marsood-inspired Light Mode palette to Portal and Analytics.
- The dashboard sidebar intentionally retains one navy/teal identity in both Light and Dark modes.
- No application JavaScript, Supabase schema, or database function changed in this release.


## Identity Repair v13
- Restores the portal login two-column layout after the v12 white parent-panel regression.
- Fixes the desktop analytics rail to a full-height fixed right sidebar.
- Adds `identity-repair-v13.css` to reduce green accents and simplify AI/visitor/conversion states in Light Mode.
- See `IDENTITY-REPAIR-V13-AR.md` and `docs/brand/` for the full brand directions.

## NEXORA Visitor Intelligence — Rules v3.0
- Adds a pure, explainable scoring module at `nexora/assets/js/visitor-intelligence.js`; it loads before the dashboard controller.
- Separates behavioral risk from lead intent. Repeated contact taps in one session do not masquerade as multiple independent leads.
- Missing or insufficient event coverage produces unavailable scores rather than a reassuring zero.
- Risk is based on in-session action patterns. Repeat visits, shared IP addresses, and normal phone/WhatsApp clicks do not raise risk on their own.
- Urgent review requires independent behavioral signal families; the rules engine never blocks visitors or excludes IP addresses.
- Historical `lead_form_response_received` iframe events remain visible as diagnostics and add no lead-score points. Existing public-site wording and design are unchanged in this update.
- New human review snapshots use `algorithm_version = 'rules-v3.0'`; previous review history remains unchanged.
- Run `node tests/visitor-intelligence.test.js` and `node tests/core-integrity.test.js` from the repository root.
- No Supabase schema, SQL migration, Edge Function, Google Ads OAuth, Session Replay, or privacy setting changes are included.
