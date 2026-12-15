# WELMITY | Complete public website preview

**Brand system:** version 1.0 · Beyond Borders. Closer to Care.

This is a cumulative source update for the existing Next.js project at `D:\welmity`. It replaces the earlier Phase 2.3 public site source files. It deliberately excludes `package.json`, `package-lock.json`, `.env*`, `.git`, `resources`, `supabase`, `src/app/dev/connection`, and `src/lib/supabase`, so the user's installed dependencies, working database configuration, migrations, diagnostic and original corporate assets are preserved. No new packages are required.

## Installation on Windows

1. Keep a copy of any independently edited source files. Stop the Next.js dev server with Ctrl+C in its terminal.
2. Extract this archive directly into `D:\welmity` (not a nested directory); accept replacement of the included source files and merge folders.
3. In a terminal in that directory, run `npm run typecheck`. If it fails, send the error; do not push anything.
4. Run `npm run dev`. Open the displayed local URL (normally `http://localhost:3000`). Keep that terminal running.
5. In a second terminal, run `npm run build` only after local review; stop the dev server first to avoid a conflicting `.next` build directory. Restart the dev server for further editing.
6. Verify `http://localhost:3000/dev/connection` still returns the existing Supabase sample row. That route is intentionally not changed by this ZIP.

## What is included

46 public/preview routes (25 fixed routes and 21 editorial detail routes). Custom not-found page and preview-only robots controls. Shared responsive navigation with dropdown groups, common footer, official logos and CSS tokens. Homepage, care guides (12), destination guides (3), articles (6), interactive public planning tools, institutional pages and three portal UI previews.

### Main routes

- `/` — homepage
- `/treatments` and `/treatments/[slug]` — searchable treatment directory and 12 detail guides
- `/destinations` and `/destinations/[slug]` — searchable destination directory and 3 detail guides
- `/hospitals`, `/doctors` — empty verified-provider directory states with filter controls; no fictitious providers
- `/services`, `/how-it-works`, `/travel-support` — patient services and process
- `/plan` — local downloadable journey checklist
- `/second-opinion` — local preparation checklist
- `/cost-planner` — user-entered budget, contingency and downloadable worksheet in chosen currency; no exchange-rate conversion
- `/compare` — select destinations and compare planning considerations
- `/knowledge` and `/knowledge/[slug]` — six editorial guides
- `/about`, `/partners`, `/partner-planner`, `/contact`, `/faq` — company, partnership preparation and assistance
- `/portals`, `/portals/patient`, `/portals/hospital`, `/portals/referral` — navigable mock interfaces, no login or operational data
- `/privacy`, `/terms`, `/accessibility` — preview disclosures, not final legal documents

## Verification performed in the isolated build workspace

- All 40 TypeScript/TSX modules passed TypeScript transpilation diagnostics (syntax check, not a full project typecheck).
- A static rendering harness evaluated all 46 public routes using their initial component state and checked rendered internal links. No missing links were found. This is not a real Next.js runtime test.
- Chromium inspected initial static render snapshots for 7 representative routes at 1440, 1024, 768 and 390 px (28 combinations). No horizontal document overflow, missing H1 or broken images detected. The preview screenshot is from this harness. React events, interactive flows, server rendering/hydration and actual Supabase connectivity must be tested in the installed project.
- The isolated environment cannot install packages from npm (DNS/network unavailable). Full `npm run typecheck`, `npm run build`, runtime testing and accessibility testing are pending on the local computer.

## Important boundaries

- This is a complete **public-facing preview**, not a production-ready healthcare service. English content only. The official font names and Arial fallback are used; actual fonts depend on availability on the viewing computer. Official logo files are unchanged. The previously installed favicon is preserved.
- No medical records, personal details, live patient enquiries, payments, appointments, bookings, or registrations are collected. The checklist and budget tools keep choices in current page state; downloads occur only when clicked. Directory pages are intentionally empty until approved providers are available. No treatment or travel prices are fabricated.
- No live authentication, storage, messaging or portal authorization. Portal views are explicitly labelled as mock interfaces. No live translations or currency conversions.
- The working Supabase client and development connection-test page remain as installed. No changes to either Supabase project, GitHub, EMS, hosting or subscriptions have been made. No new paid dependencies or APIs are required.
- Before launch: approve verified provider content, brand/legal disclosures and official contacts; review privacy and clinical-service boundaries; approve Supabase schema and secure RLS/role controls for enquiries and portals; test consent, spam prevention, authentication, secure document access, accessibility and security; remove the temporary diagnostic table if authorized; configure domain, hosting and verified production metadata. Keep robots blocked until launch approval.
