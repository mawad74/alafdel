# NEXORA frontend

This directory contains the NEXORA portal, dashboard, CSS, JavaScript, themes, tracking scripts, session-replay client, and landing-page builder.

- Portal: `portal.html`
- Analytics dashboard: `dashboard.html`
- Visitor intelligence: `assets/js/visitor-intelligence.js` (rules-v4.0)
- Universal site tracker: `assets/js/tracker.js`
- Session replay client: `assets/js/session-replay.js`
- Landing builder: `assets/js/landing-builder.js`

See the root `README.md` for architecture and `DEPLOY-STEPS-AR.md` for deployment. Database migration files are not present in this package; do not infer that a schema change is required from this frontend directory. The checked-in `supabase/schema.snapshot.sql` is a reference snapshot only and must not be executed directly on production.


## Session replay consent

Universal replay is opt-in. A missing preference is treated as no consent, and consent is scoped to the current hostname. The customer website must present its own notice and consent choice, then call `window.NEXORA_REPLAY.acceptConsent()` or `window.NEXORA_REPLAY.declineConsent()` after the tracker loads. Do not copy consent from another website. Keep replay disabled until this UI and the site's privacy notice are in place.
