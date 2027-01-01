# NEXORA frontend

This directory contains the NEXORA portal, dashboard, CSS, JavaScript, themes, tracking scripts, session-replay client, and landing-page builder.

- Portal: `portal.html`
- Analytics dashboard: `dashboard.html`
- Visitor intelligence: `assets/js/visitor-intelligence.js` (rules-v4.0)
- Universal site tracker: `assets/js/tracker.js`
- Session replay client: `assets/js/session-replay.js`
- Landing builder: `assets/js/landing-builder.js`

See the root `README.md` for architecture and `DEPLOY-STEPS-AR.md` for deployment. Database migration files are not present in this package; do not infer that a schema change is required from this frontend directory. The checked-in `supabase/schema.snapshot.sql` is a reference snapshot only and must not be executed directly on production.


## Session replay — automatic start

Universal Replay starts automatically on public pages when the site is verified, the plan enables Replay, and `replay_enabled` is true. It does not display a first-visit consent popup. Previous explicit opt-outs saved by older versions remain respected.

Privacy controls are always applied: all input values are masked, forms and private sections are blocked, sensitive account/payment routes are excluded, Canvas and cross-origin iframes are not recorded, and a recording is limited to 30 minutes. Sites can add `data-private`, `data-rr-block`, or `data-sensitive-section` to regions that must be blocked, and `data-rr-mask` or `data-sensitive` to text that must be masked.

A website may add `data-nexora-replay-stop` to an opt-out control or call `window.NEXORA_REPLAY.disable()`. A site settings surface owned by the customer may call `window.NEXORA_REPLAY.enable()` to turn it back on. The site owner must publish a privacy notice and document a lawful basis appropriate to the visitors and processing; legitimate interest requires a documented balancing assessment and must not be used for sensitive data. See `SESSION-REPLAY-AUTOSTART-AR.md`.
