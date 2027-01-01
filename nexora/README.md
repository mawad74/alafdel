# NEXORA standalone folder

This directory contains the complete NEXORA frontend: portal, analytics dashboard, CSS, JavaScript, theme controller, images, tracker scripts, and session replay scripts. It can be copied as a unit into a separate repository. See the root `README.md` for the domain-path changes required when moving to a new domain.

## Quality v5 notes
- Dark and low-glare Light themes are selected from the sun/moon control and saved in localStorage. The NEXORA logo switches to a dark-friendly asset in Light Mode.
- One Arabic RTL date-range picker serves global analytics and Super Admin date filters. Super Admin calendars expand in-flow and do not overlap the following section.
- Upgrade requests use a separate secure Supabase RPC and are recorded as `request_type = 'upgrade'`. Run the SQL migration in `supabase/migrations/` before deploying the frontend.


## Reference Palette v12
The Portal and Analytics pages load `assets/css/reference-palette-v12.css` after the v11 palette. Content surfaces use white/off-white/neutral gray. The dashboard sidebar is intentionally fixed to the same navy/teal design regardless of selected theme.
