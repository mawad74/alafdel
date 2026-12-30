# NEXORA + Al Afdal — Organized Static Project

Build: 20261231-theme-v2

## Project boundaries

- `index.html` and `privacy-policy.html` are the public Al Afdal website.
- `assets/alafdal/` contains only Al Afdal styles, scripts, and images.
- `nexora/` contains NEXORA portal, analytics dashboard, and its own CSS, JavaScript, and images.
- `nexora-portal.html` and `visitor-dashboard.html` are tiny compatibility redirects for old bookmarks. The real NEXORA pages are `nexora/portal.html` and `nexora/dashboard.html`.

## Theme

NEXORA starts in Dark Mode. Use the sun/moon control in the portal or dashboard to switch theme. The selected theme is stored in this browser using `localStorage` (`nexora-theme-preference`) and synchronizes across NEXORA tabs on the same browser.
- Light Mode uses a refreshed accessible palette across portal, dashboard, cards, tables, forms, modals, and navigation.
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
