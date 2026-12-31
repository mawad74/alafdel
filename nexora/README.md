# NEXORA standalone folder

This directory contains the complete NEXORA frontend: portal, analytics dashboard, CSS, JavaScript, theme controller, images, tracker scripts, and session replay scripts. It can be copied as a unit into a separate repository. See the root `README.md` for the domain-path changes required when moving to a new domain.

## Quality v5 notes
- Dark and low-glare Light themes are selected from the sun/moon control and saved in localStorage. The NEXORA logo switches to a dark-friendly asset in Light Mode.
- One Arabic RTL date-range picker serves global analytics and Super Admin date filters. Super Admin calendars expand in-flow and do not overlap the following section.
- Upgrade requests use a separate secure Supabase RPC and are recorded as `request_type = 'upgrade'`. Run the SQL migration in `supabase/migrations/` before deploying the frontend.


## Reference Palette v12
The Portal and Analytics pages load `assets/css/reference-palette-v12.css` after the v11 palette. Content surfaces use white/off-white/neutral gray. The dashboard sidebar is intentionally fixed to the same navy/teal design regardless of selected theme.

## Visitor Intelligence Rules v3.0
- `assets/js/visitor-intelligence.js` is the deterministic, explainable scoring module and must load before `assets/js/dashboard.js`.
- Lead intent is deduplicated by distinct session. Risk uses behavioral patterns within a session and requires sufficient evidence coverage.
- Inadequate event coverage produces NULL score snapshots. A missing event feed is not treated as low risk.
- Iframe-load response events are diagnostics only and add no lead-intent points. This update leaves the public website's copy and visual design untouched.
- Human review remains authoritative for qualified leads, contacted leads, and confirmed customers. Existing historical reviews are retained.
- No automatic visitor blocking or IP exclusion is performed by scoring.
