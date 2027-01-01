# NEXORA + Al Afdal — Foundation Release

Release: `2027-01-01-foundation-v3-auto-replay`

## Project layout

- `index.html`, `privacy-policy.html`, and `assets/alafdel/` are the public Al Afdal website.
- `nexora/` contains the NEXORA portal, dashboard, analytics, tracking and landing-page builder UI.
- `api/landing-page.js` and `vercel.json` route published path-based landing pages through the Supabase landing-page function.
- `supabase/functions/` contains the 14 normalized Supabase Edge Functions.
- `supabase/config.toml` records each function's gateway JWT setting; each handler retains its own authorization checks.
- `supabase/schema.snapshot.sql` is a schema-only reference snapshot, not a migration.
- `tests/` contains release integrity, visitor intelligence, click-quality evidence and static QA checks.

## Architecture and safety boundaries

- Landing pages are served as paths on the same host (for example `/offer-name`), not as separate customer subdomains.
- NEXORA tracking is installed once per site and the same site-bound tracker can be reused on path-based landing pages.
- Visitor intelligence is an explainable `rules-v4.0` scoring module. It does not block visitors or create IP exclusions.
- Geo exclusion is a separate queued worker, configured per site/customer/campaign. Unknown geography and shared-IP uncertainty are skipped rather than automatically excluded.
- Phone/WhatsApp clicks are intent signals, not proof that a call connected or a message was sent.
- Session Replay auto-starts on public pages only when enabled for a verified site, masks input values, blocks forms and sensitive sections, and skips account/payment/admin routes. No first-visit consent popup is displayed; site owners remain responsible for a suitable lawful basis and a clear privacy notice.
- Public browser code contains only public/publishable credentials. Never place service-role, secret API, Google OAuth client secrets, refresh tokens, or other credentials in browser code or Git.

## Test the release

From the repository root (Python 3.11+, Node.js 18+, and TypeScript required):

```powershell
python -m pip install -r requirements-qa.txt
npm install --global typescript
python tests/run-release-qa.py
```

The script checks JavaScript syntax, TypeScript syntax transpilation (not Deno type-checking), CSS parsing, HTML IDs and local assets, source/version consistency, schema RLS markers, per-function auth configuration, and the Node test suites.

## Deploy

See `DEPLOY-STEPS-AR.md`, `SESSION-REPLAY-AUTOSTART-AR.md`, and `scripts/deploy-functions.ps1`. The deploy script requires a logged-in Supabase CLI and asks for explicit confirmation before deploying functions. It does not run SQL migrations or modify database data.

## Database snapshot policy

`supabase/schema.snapshot.sql` is included only as a review reference. Do not run it against production. The source backup's `data.sql` is intentionally excluded from this release package because it contains private application data. Keep the original backup stored securely and never commit it.
