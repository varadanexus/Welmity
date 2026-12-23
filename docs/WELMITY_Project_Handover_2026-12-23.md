# WELMITY — Complete Project Handover

**As of 23 December 2026 (IST)**  
**Owner:** Dr. Prudhvi Althi, Founder & Chairman, Varada Nexus Private Limited  
**Purpose:** Transfer context to another ChatGPT account or coding assistant and continue WELMITY without repeating L14 or changing the approved production application.

> **Read this entire document first. The owner's instructions in Section 1 take precedence over older prompts and handover notes.** L14 is closed and live. L13 has not started. Do not assume its detailed scope or begin it without the owner's instructions.

This handover consolidates the project history in the original ChatGPT conversation, the owner's decisions, and Cline's implementation/release reports. It is not a replacement for the source code, migration history or actual application state. Claims about builds, tests and deployments are reported results, not independently re-executed by ChatGPT. Recheck changing identifiers and status when required. No credentials, patient records, private contact details, passwords, API tokens, MFA codes, or secret configuration values are included.

## 1. Mandatory owner instructions and collaboration workflow

These instructions are especially important because prior work repeatedly became unnecessarily complicated. Do not revert to that earlier process.

### 1.1 Normal development cycle

1. Work directly in the existing Windows development checkout `D:\welmity` unless the owner explicitly asks otherwise. The local server is `http://localhost:3000`.
2. Make the changes requested by the owner; preserve existing working features, current configuration, unpublished files and unrelated work.
3. The owner personally logs in and reviews the real local application, desktop/mobile as applicable. **Do not require the owner to use a separate QA server, do not establish a new QA service, and do not conduct unnecessary automated browser or synthetic end-to-end acceptance testing.** Keep manual owner review as the default acceptance method. Run essential TypeScript, compilation/build and focused checks needed to ensure the implementation starts and does not break. Flag genuine data/security risks and necessary database compatibility checks clearly; ask before expanding scope or provisioning infrastructure.
4. While the owner is listing UI issues, collect them in order. Do not give a prompt until the owner asks for a consolidated prompt. The owner often supplies screenshots one at a time. When asked, produce one complete, copyable Cline prompt, not a sequence of speculative phases.
5. Keep the server running and report the exact localhost route(s) to inspect. No screenshot galleries, new worktrees, new test accounts, or additional authentication steps merely to review the UI. The owner does not want the local application called a “preview” environment; legitimate functionality such as a retention policy Preview button may retain that label.
6. Stop after implementation and essential checks for owner visual/functional feedback. Do not assume a feature works from HTTP 200, build success, or static code alone. Report any migration-dependent capability as incomplete until activated and verified.
7. When approved, prepare the exact release-only change set, apply only separately authorized database migrations, commit/push/deploy only with explicit authorization, verify the published revision, and keep local Git synchronized. No blanket staging, unrelated refactoring, destructive resets, force-pushes, or unpublished changes in production.
8. Keep final reports concise and actionable. Clearly identify actual executed checks versus not tested, manual approval, blockers, and next decision. Avoid repeatedly requesting approval for the same authorized action or restarting completed investigations.

### 1.2 Non-negotiable operational boundaries

- **Backups:** Only create a backup when explicitly requested. If requested, provide terminal commands for the owner to execute manually; do not automatically create backups or tell Cline that backups are mandatory as a routine release step. Flag concrete recovery risks without initiating a backup.
- **Production publishing:** Netlify deployment auto-publishing stays locked. Only temporarily use the controlled release mechanism for the specific owner-authorized revision, then preserve/restore the lock. Public visitor access and publishing control are different. Do not unlock to make the website public.
- **Traffic:** Published deploys allow all traffic; unpublished deploys block traffic. Preserve these and existing application access controls. L14's maintenance hold was an owner instruction, not a newly discovered technical switch; it has been lifted. Do not create a maintenance switch now.
- **Costs:** No unapproved paid subscriptions, providers, new infrastructure, or recurring spend. Preserve WhatsApp budget/cost confirmations and AMITY free-tier only, with zero paid overage. Never initiate real WhatsApp messages, emails, calls or campaign dispatch just to test software; user-directed real operations are different from development testing.
- **Data:** Localhost has working authentication and connects to the WELMITY production Supabase project; it is not an isolated database. Saving genuine lead changes there persists real records. Never submit fake production enquiries, alter real patient records to test, execute retention cleanup, or change policies without authorization. Manual inspection can use cancellation/read-only paths; user may choose their own test contact. Do not expose or embed secrets, OTPs, MFA codes, patient details or production records in source, reports or logs.
- **Security:** Preserve authentication, MFA, QA account eligibility, RBAC, RLS, scoped queries, restricted runtime roles, server-side authorization, consent rules, audit logs, retention controls, secure document access, and existing provider fail-closed protections. No bypass to improve UI or caching. Confidential patient and lead data must not be stored in persistent browser caches (localStorage, IndexedDB, service workers or public CDN). Keep session-bound memory cache with revocation/expiry invalidation and required audit checks.
- **Scope:** WELMITY is distinct from Varada Nexus EMS 2.0. Do not touch `D:\Varada EMS 2.0`, `new-ems`, other sites, or their Supabase/data/configurations. Do not touch production deployment or databases merely to inspect source. Preserve all current working WELMITY modules, including existing WhatsApp, AMITY, Contact Directory, Email, Call Management and website functions.
- **Design:** Owner wants premium, original corporate UI; WELMITY's existing navy/teal/white branding, restrained surfaces, efficient use of desktop width at 100% zoom, clean alignment, logical sections, readable typography, meaningful professional Lucide icons, official WhatsApp logo, and responsive mobile/tablet behavior. No generic repeated grid icons, boxed lead names, duplicate menus, giant cards, clumsy blocks, unexplained raw UUIDs, inactive controls, filler copy, or horizontal overflow in the normal default table. Each sidebar destination has its own page, not the same lead directory with a different heading. Prefer true real functionality to decorative buttons.
- **Release safety:** Preserve `.env.local`, existing worktrees, lockfile, migrations and unrelated files. No hard reset, destructive clean, force-push or blanket staging. Do not rewrite applied migrations. Only additive migrations where necessary; verify exact target and pending migration IDs before owner-authorized application. If history or release files differ unexpectedly, investigate rather than assuming they are safe to push.

## 2. Business and application context

WELMITY is the international medical tourism/healthcare coordination initiative of Varada Nexus Private Limited, a doctor-led company based in Andhra Pradesh, India. The name is derived from Wellness + Amity. The business connects international patients with care in India, assists with planning, coordination, second opinions, costs, medical records handling, travel and hospitality, and develops relationships with healthcare providers and referral partners. It is not a substitute for clinicians or an unrestricted store of clinical records. Preserve existing consent notices and secure channels.

- Public site: https://www.welmity.com
- GitHub: https://github.com/varadanexus/Welmity (branch `main`).
- Local workflow: Windows, VS Code + Cline; use the local repository/server and owner manual review. ChatGPT historically prepared consolidated Cline prompts and reviewed reports/screenshots; Cline implemented the code and executed releases. Do not represent ChatGPT as having directly operated the owner's Windows environment when that did not occur.
- Application: Next.js / React / TypeScript, Supabase/PostgreSQL, GitHub and Netlify, protected admin/EMS workspaces, integrations including WhatsApp (existing provider paths), Google Drive, email and call handoffs, AMITY AI. Use repository package/README and actual runtime as authoritative; do not introduce another framework. Current root commands reported: `npm run typecheck`, `npm run build`, `git diff --check`, focused existing scripts.
- Public-facing visual direction: high-quality realistic imagery, corporate editorial layout; approved founder image is colour for WELMITY (do not replace without permission); consistent website nav and responsive layout. Founder image and photography rights/approval metadata must be preserved.

## 3. Verified last production and local baseline (at L14 closure)

| Item | Last reported verified state |
| --- | --- |
| Release | L14 — fully released, operations resumed, officially closed |
| Closure date | 23 Dec 2026 IST |
| Published code commit | `01e745d020432346e4719428e7fc2fedb7aface5` |
| Prior production baseline | `b397a9291c33aa653a4793868fcf0ea54712ebe2` |
| GitHub `main` and local `main` | Both at published code commit, 0 ahead / 0 behind at closure, before any later documentation-only commits |
| Published Netlify deploy | `6b2c064c63830bab719135fb`, published and ready |
| Prior Netlify deploy | `6b2ba0b8a0e13f68a3f9f7de` |
| Netlify project label | `welmity-preview` (project label; public URL is www.welmity.com; do not rename unnecessarily) |
| Production deployment lock | Active, automatic publishing locked intentionally |
| Published deploy traffic | Allow all traffic; no set IP/geographic restrictions; existing L14 owner acceptance IP exception retained |
| Unpublished deploy traffic | Block all traffic |
| L14 maintenance hold | Lifted by owner authorization; no separate L14 technical switch found |
| Supabase project | `gokdkwtgudroxvkmibmn` |
| Supabase migrations | 140/140 synchronized, none pending |
| Schema / runtime role | `welmity_admin`, `welmity_admin_runtime` |
| Local primary checkout | `D:\welmity` |
| Local server | `http://localhost:3000`, last PID 13964 (may change) |
| Production build | Exit 0, 168/168 static pages, TypeScript passed |
| Production release inventory | Exactly 44 approved files; no generated PDF/image assets committed |
| Git safety | Fast-forward push only, no force-push/unrelated commits. At closure index empty, unpublished work and `.env.local` preserved. Six worktrees preserved. |
| Handover closure note | `D:\welmity\docs\L14D5-L14D6-acceptance-checklist.md`; closure recorded locally and unstaged at the time. |
| Next phase | **L13 not started; wait for owner's scope.** |

**Documentation-only handover note:** If this file is subsequently committed to `main`, that new docs-only commit is not a new deployed application release. Do not interpret the resulting difference between GitHub `main` and Netlify's published code commit as a reason to deploy. Safely fetch/synchronize local `main` without overwriting unpublished work, and keep the Netlify lock active. Recheck actual HEAD/deployment/migration state before L13. This file deliberately records the last published code revision rather than trying to encode its own future Git commit SHA.

### Production smoke results and limitations

Cline verified Homepage, Contact, Cost Planner, admin and multiple workspace routes returned HTTP 200; HERO-01 returned HTTP 200 image/webp; Cost Planner contained 11 controls. The unauthenticated admin API returned HTTP 401, as intended. No real forms or communications were submitted during production smoke checks. **HTTP status is not authenticated end-to-end acceptance**. The owner manually reviewed and accepted the local application, including existing/new WhatsApp conversation routing, missing consent rejection, coordination versus marketing consent, and cancellation at the charge confirmation; these are owner-reported manual checks. Authentic production workflows remain available for owner review. No need to rerun the old QA programme.

Known build warnings: two pre-existing non-blocking Turbopack broad dynamic file-pattern warnings in `src/lib/amity-medical-server.ts` (medical index). Do not fix unless actually necessary/requested.

Recovery note: the earlier report identified an encrypted backup from 20 Dec 2026, hashes matched and restore previously verified, covering a 111-migration baseline; WAL-G enabled, point-in-time recovery reported disabled. This predates 140 migrations. No new backup was created, per owner instructions. Treat recovery limitations as a risk to flag, not an instruction to create backups automatically.

## 4. L10–L12 foundations (released prior to L14)

WELMITY WhatsApp work began from L9E local regression coverage. Do not regress the following:

- L10: production WhatsApp inbound auto-refresh/live polling, secure attachments via Google Drive Shared Drive `WhatsApp`, inbox improvements; budget decision ₹5,000/month, retention 365 days, owner cost-plan values ₹5/template and ₹1/free-form. These are owner decisions/configuration, not claims about live carrier/provider tariffs; verify settings if relevant. Unknown/known contacts should use one inbox, with names and mobile numbers from the proper contact directory rather than technical identifiers. Contact data/consent preserved, sender-level status and sent document visibility were requested; existing protected attachment flows remain.
- L11C.1: premium Lucide icons, streamlined conversation header, original WhatsApp logo, New Chat near/above recycle controls, contextual search/contact/details under overflow, improved inbox reply area at 100% zoom. WhatsApp icon matches workspace icons except green in Command Centre where requested.
- L12C.1: single unified Templates button, no separate approved-template/freeform dropdown clutter. Existing fixed operational templates (five mappings at the time) preserved, dynamic templates require independent revision-bound authorization, variable personalization/preview and cost estimation/confirmation preserved. Normal free-form composer available where allowed. Outside service window use applicable authorized template; stale mapping/authorization rejected.
- L12D campaign work: eligibility/personalization/pricing, background processing/scheduling, campaign controls/analytics and integrated release roadmap. L12D.5 specifically addressed audience selection performance with immediate toggles, background calculation, ~300ms debounce, preserved filters/scroll. Preserve all existing implemented capabilities; audit actual repository if L13 depends on them. Do not assume a roadmap item exists solely because it was planned.
- L13 was intentionally deferred so L14 public launch could finish. The detailed authoritative L13 specification is not established in this handover; inspect current repository/handover and ask the owner what to build before changing code.

## 5. L14 public website and AMITY programme

L14 was accelerated for public launch. The delivered site is premium corporate, doctor-led, aligned consistently, with realistic approved imagery and responsive behavior. Owner asked for lead generation via all relevant forms rather than dead-end pages. Preserve accurate claims, data handling and source attribution.

Website scope over L14 included Home, About Us (colour founder portrait, Chairman details, Wellness + Amity naming), Our Approach, Departments, International Patient Services, Travel Assistance, Process, Contact, Why India, Accommodation, Currency, AMITY AI, FAQ, Plan Your Journey, Medical Records, Second Opinion, Healthcare Cost Planner, Visa, Airport, Patient Stories, Testimonials, Doctors, Hospitals, Insurance, Careers, Media, Partners, Legal/Privacy/Terms and knowledge resources. Where provider listings were not verified, launch with verified specialty guidance rather than inventing doctors/hospitals or partnerships. Owner wanted Why India in navigation, public healthcare comparisons and information qualified appropriately; care decisions remain clinical, operations coordinate. Maintain departmental contact organization and existing email addresses (retrieve from code; do not invent). Remove unnecessary public legal version/print controls per previous approval, preserve legitimate Knowledge Centre actions. Sticky header and nav near Plan your journey CTA, high-quality imagery, consistent non-zigzag alignment, improved process icons/separators, responsive at 100% desktop. Do not reintroduce removed filler/duplicate notices.

AMITY AI is a concierge that helps with medical travel. Preserve first-visit dialog, concise privacy reminder not to share medical reports, contextual navigation and existing provider routing. Owner approved free-tier-only operation, no paid overage. Earlier G11 acceptance reported Groq genuine request for exact `qwen/qwen3.8-27b` under configured free-tier limits (10 requests/minute, 100/day, 8000 tokens/minute, 200000/day); Cloudflare remained fail-closed pending free-tier evidence, not permanently disabled. These are historical configuration facts, not current provider guarantees; preserve existing verified configuration and do not enable unverified paid calls or live AI activation on your own. Maintain provider quotas, safety/privacy and AI-only analytics. L14 centralizes actual enquiries in Leads Workspace, not separate AMITY live management.

### HERO-01 correction (L14R4)

Approved one-file `src/lib/photography.ts` registry change:

```ts
'HERO-01': {
  classification: 'synthetic',
  rights: 'Owner-directed restoration of existing WELMITY concept for homepage opening only (L14D.5)',
  approved: true,
  published: true
}
```

Existing approved files remained unchanged:
- `public/images/welmity/hero/hero-01.webp` — Git blob SHA `1154025a4650761c4e3e0c87d5cf9a14c3ce2e43`.
- `public/images/welmity/hero/hero-01-mobile.webp` — Git blob SHA `8624c9b95dc1272c05ef8dc5efe8d586799a3911`.

Use `git hash-object` for comparison with Git blob hashes; ordinary file SHA-1 is different and previously caused a false blocker. No regeneration/replacement/optimization of these approved assets; preserve existing responsive selection, fading/scroll effect, header, text readability and CTA. Both working files matched Git blob hashes and `git diff` was empty; production image request returned HTTP 200 image/webp.

### Public form controls

23 existing website service intents and 11 relevant partnership categories were exercised with synthetic mappings. Use actual website intake definitions instead of inventing classifications. Fixed searchable selectors that previously displayed only their current selected value (e.g. USD). All supported options should open regardless of previous selection; complete appropriate country, country dialing code, languages, currency, specialty, destination, room, contact method and enquiry options. Currency displays code plus name, preserves existing exchange-rate provider and conversion, no new paid API. Time zone shows readable city/region + UTC offset, supports search, retains IANA identifiers (e.g. Asia/Kolkata) internally, computes relevant date/time offsets including DST; no hardcoded misleading offsets. Reusable controls support keyboard, Escape, focus, viewport positioning, scrolling, mobile. Form data/consent and original source preserved. Information such as preferred language, WhatsApp number, contact time, time zone, contact method and country must remain intact. Owner requested complete contact info on lead-generating forms (callback, planner, second opinion, etc.). Website forms funnel into central Leads, not disconnected registers.

## 6. L14 Leads Workspace — approved final functionality

### Architecture and navigation

The initial Leads workspace incorrectly displayed one generic directory under every sidebar label, including Settings/Retention; default `/admin/workspaces/leads` was blank with an All Leads heading. This was corrected. Workspace opens Overview by default; missing or invalid page fallback; selected sidebar and content correspond. One overview only. Existing direct routes retain compatibility. All Leads expands to five category destinations, no duplicate horizontal status-navigation buttons. Dedicated icons must render, not merely exist in mapping. Relevant page functions:

- Overview: compact actual-data operational metrics, relevant summary/charts, no entire generic directory.
- All Leads: combined directory, search, actual useful advanced filters, sorting, pagination, export, column selection, select mode. No duplicate horizontal category/status buttons or calendar/kanban selectors when sidebar links already serve them.
- Patients, Hospitals, Referral Partners, Concierge Services, Others: scoped category directories.
- New & Unassigned: intake queue, assignment controls; My Leads: authorized personal queue; Follow-ups: calendar/agenda; Pipeline: Kanban using canonical statuses; Closed & Archived: historical records and existing authorized restore; Assignments: team work; Reports: actual analytics; Retention Policy: dedicated configuration/history/upcoming actions; Activity & Audit: dedicated feed and filters; Settings: genuine supported workspace capabilities, never the lead directory. No fake reports or decorative nonfunctional settings.

### Directory and selection

No permanently visible selection checkboxes. Default: entire row clickable, plain-text primary lead name, hover, keyboard activation, reference not visible in directory/card rows. Retain lead references internally and authorized exports/audit; display reference inside detail modal. Select button reveals checkbox column and Select All, changes row clicks to toggle selection, count/bulk assignment and Done/Cancel; exit clears/hides appropriately. Existing authorized bulk actions preserved, no permanent deletion. Use readable status and priority separately, compact count, date/time, source/channel, assignment, contact and purposeful columns. Avoid empty spacer column, needless horizontal scrolling and duplicate row controls. Full-row and on-demand selection accepted.

### Five lead categories

Use a single authoritative lead record/data model, not independent databases:
1. Patients: treatment, individual medical/customer enquiries, second opinions, consultations, medical records, estimate and planning.
2. Hospitals: hospitals, doctors, clinics, healthcare institutions, diagnostic/rehab providers.
3. Referral Partners: agents, international healthcare facilitators, corporate/insurance/referral partners.
4. Concierge Services: travel/visa/flights/accommodation/airport transfers/interpreters/hospitality etc.
5. Others: valid permanent category for unrelated or ambiguous enquiries. Replace visible “Classification review” label with Others; may retain internal review metadata, never force reclassification.

Classify website/AMITY enquiries from actual service definitions; allow authorized reclassification into any category, preserving fields, source, consent, references, original submission, existing retention bindings and audit history. No guessing classifications for ambiguous enquiries. Category selection in Workflow and Add/Edit Lead, counts/filtering/reports/assignment/pipeline/directories reflect category updates. Distinct icons User Round, Hospital, Handshake, Concierge Bell, Folder Open (or supported equivalents). No extra migration required for Others; pending manual migration already accommodated it before activation.

### Manual Add Lead

Primary Add Lead button top right (plus icon), opens premium modal; offline manual creation now database-enabled. Required appropriate category/subcategory, individual/organization name, contact person/designation, mobile/WhatsApp/email/country/city/address where relevant, preferred language/method/time/timezone, dynamic entity/enquiry fields, source (offline meeting, call, direct contact, referrals, exhibition, etc.; preserve actual 8 source definitions), status, priority, coordinator, follow-up and note; contact permission with evidence, never infer marketing consent. Manual intake distinct from website/AMITY, server-generated reference, validation, duplicate checks, idempotency submission token, creator/timestamp, transactional activity and assignment, audit and existing retention defaults. No fake Save. Database migration installed at final 140/140. User personally accepted interface.

### Premium fixed-size details modal

Large centered responsive modal (width up to 1160px in final report, 88% viewport height desktop), consistent dimensions/position between Overview, Enquiry Details, Communication, Workflow, Activity, Follow-ups, Notes, Patient Case when applicable. Independently scrolling body, fixed header/tabs/footer, mobile fullscreen, proper close area (44px, 22px icon), Escape/focus restoration. Header displays initials/name/category/reference/country/status/priority/assignee. Details open from any row/card, underlying page stays mounted. Reference only in modal for usual directories. Meaningful readable two-column areas and grouped fields, original submission collapsed/read-only, no raw ID display when names are available. Activity readable timeline, local dates and friendly actions, preserve audit data.

- Edit Lead button only on Overview for eligible users/records; hidden while edit mode active. Form replaces read-only content rather than appending; fixed footer Save/Cancel, category-specific fields from actual intake. Functional operational corrections for patient, customer, hospital/doctor, referral/partner, concierge, others. Nonclinical contact/organization/enquiry operational values only, original evidence immutable.
- Workflow tab visible functional status/workflow stage, priority, coordinator assignment/reassignment + reason, Lead Category, notes/proposal where supported, eligible conversion/archive/restore with sensitive confirmation. Follow-ups schedule/reschedule/complete/outcome. No new lifecycle states invented, preserve server validation.
- Unified Save Changes: changes are drafts across tabs, no auto-save on selector change, enabled only when different, preserve scroll/modal size/current tab when saved (do NOT reset to Overview). Background update affected data, success feedback, revision/duplicate protection and transactional batch save. Clear pending state only after successful persistence. On failure keep values and modal.
- Dirty-close confirmation: show actual changed fields, previous/new values; Continue Editing, Discard Changes, Save & Close. Close/Escape/outside/navigation guard, native warning for reload/tab closure, no warning if clean. Save & Close closes only after success. Sensitive transitions retain explicit confirmation.
- Fast opening: user reported ~3s delay, traced to awaiting full details response before rendering and reuse of opener after save. Now shell mounts immediately from authorized list row, display header/initials/status immediately; skeleton for unloaded details; progressive on-demand sections; no all-tab blocking. Synthetic initial owner SQL calls 10→5; 50% reduction reported. <200ms was target, not measured browser benchmark; owner manually approved final behavior. Preserve access audit and revocation protections.

### Activity & Audit

Raw log replaced with structured readable timeline/event inspection. Server-side search, actor/event filter, UTC date range, deterministic pagination and filters retained during refresh. Authorized metadata CSV export of complete filtered results (old 500-event restriction removed), CSV escaping/export audit and confidentiality preserved; no export of unnecessary note contents. Synthetic 510-event export tested. Do not alter/delete audit history. Display actor names, dates, event icons/readable operation labels, authorized changes; no raw UUIDs as primary data. Preserve permission and expiry/redaction.

## 7. Contact Directory, communications and retention integration

- Leads Communication tab Enquiry Contacts opens an in-place contact detail modal, not a generic unrelated directory. Name, available number, WhatsApp/email, organization, preferences and permission, copy/edit actions; save/link using canonical source-linked Contact Directory identity, do not create independent unrestricted copies or automatically merge ambiguous identities. Corrected contact/organization projections use authorized operational fields without overwriting original evidence. User can add missing valid number via protected edit; do not send automatically.
- WhatsApp handoff selects exact existing conversation when unique; otherwise opens the authorized new-chat flow for the intended contact, prefilled number and existing verification/save drawer. Existing message history, composer, templates, personalization, service-window and cost-confirmation safeguards retained. Use official logo. Missing/invalid number or permission must block inappropriate messages. Coordination consent never implies marketing authorization; saving contact never grants marketing consent; preserve unique identities, no duplicate conversation creation. Email Composer prefills recipient; Call Management prepopulates number if supported, no automatic call. Both use fresh authorized contact retrieval and check expiry.
- A late correction fixed archived lead visibility in active Enquiry Contacts; archived/expired leads now excluded from directory results and WhatsApp matching. Implemented in `src/lib/admin/contact-directory-db.ts` in both original and final RC. Restricted-runtime acceptance: all five categories appeared in All Contacts, Enquiry Contacts and Preferences, corrections/reclassification reused one entry, duplicate creation rejected, original submission token/consent unchanged, restricted views no matching leads. Four handoffs passed authorized/unauthorized/unknown permission boundary, archived/expired WhatsApp rejected, corrected number used. Full automated live-dispatch matrix was not completed because old isolated schema lacked some live structures; owner explicitly requested no further QA and manually accepted all five remaining checks (existing chat, verified new chat, missing consent, coordination vs marketing, cancel cost no dispatch). Do not call this automated end-to-end coverage. Owner approval was sufficient to authorize L14 release. No real messages/calls were sent during Cline tests.
- AMITY's Enquiry Management and duplicate live management controls removed from navigation/legacy routes redirected to Leads. Preserve existing `welmity_admin.amity_live_enquiries` authoritative intake and source, consent, records, assignment and activity; no duplicate database. Existing expiry mechanisms preserved. Do not independently alter existing AMITY obligations or cleanup. AI-only analytics/config/sandbox remain, read-only conversion analytics may remain, synthetic sandbox isolated from live leads.

### Retention incident and policy disposition

Root cause: Preview in original retention form called `publish-policy` with confirmation true, unintentionally creating production v2. Corrected local Preview/Cancel to calculate only, explicit Save separate (confirmation and protections). Preview must never create a policy, increment version, change applicability, audit mutation, or schedule cleanup. Dedicated Retention Policy page renders only policy configuration/current vs scheduled/history/upcoming actions, no directory KPIs/filters. Derive currently effective vs latest published from actual date logic. Use meaningful case/actor names where available. Show structured policy differences and explicit confirmation about publication.

Owner-approved policy disposition:

| Policy | Effective date UTC (reported) | Review days | Closed/cancelled case retention days |
| --- | --- | ---: | ---: |
| v1 | 2026-12-23 | 30 | 365 |
| v2 | 2026-12-24 | 30 | 365 |

Both have identical durations. v2 was accidentally created, with no cases bound to it at the time of investigation; v1 had one bound case. Preserve both immutable policy versions and publication audit records, exact effective dates, existing case bindings and deletion schedules. Do not create compensating v3, delete/rewrite v2 or rebind cases. No cleanup executed; historical cleanup activity was not conclusively established. The approved case policy is active-case review every 30 days and completed/cancelled retention 365 days. Component-runtime Preview/Cancel 3 cycles produced 0 API mutations/persistent write attempts, production policy and publication audit fingerprints unchanged; this was not a full browser DB test. Owner manual acceptance performed. Do not revise durations or test Save against production unless actually authorized to modify policy.

## 8. Performance and confidentiality implementation

Initial cache implementation was ineffective in practice: route-keyed Leads content recreated state and awaited response on every revisit despite cached result. Shared shell persistent; corrected initial rendering of fresh authorized cache, background revalidation for eligible older data and state preservation. Immediate fresh repeat visits can reuse results without request where authorized, delegated assignments need fresh server authorization. Preserved ~45-second maximum confidential cache lifetime, guarded ~30-second background refresh, retention deadline shortens lifetime. Memory only; actor/session/permission scoped, deduplication, selective fetch, abort/stale response prevention, cache clearing on logout/session/account change and cross-tab logout, do not repopulate stale unauthorized cache. Retention/permission/access revoke invalidation; fresh audited details as required. Suppress background refresh while editing or modal open, page hidden/inactive. Preserve per-page filters, sorting, pagination, columns and scroll; non-confidential display preferences may persist via existing preference mechanism. Mutations invalidate only affected data and update server-authoritative display. No misleading cookie prompt: ordinary application memory caching needs no extra browser permission; no forced optional cookie acceptance; protect confidential data and required audit. Shared improvements should not regress other EMS workspaces, and actual owner-observed navigation matters more than declaring a cache exists.

## 9. Database implementation and migration history

Last production project `gokdkwtgudroxvkmibmn`, `postgres` DB, `welmity_admin` schema. Local app uses hosted Supabase, not local test DB. Historical report used runtime pooler through restricted role; no connection passwords or secret values here. `.env.local` is Git-ignored and present in original Windows checkout. Admin 503 in isolated checkout was caused by missing env configuration, not MFA; do not copy production credentials into isolated environments or disable guards. Original server is the owner review path. Use existing secure credentials mechanism, never put values in prompts/source.

Migration history reconciled from earlier uncertainty to 138/138 before operational lead editing. Two additive migrations were explicitly authorized and applied, with exact single-file dry runs, no history repair or unrelated migrations:

1. `supabase/migrations/20261223120000_welmity_lead_operational_edits.sql` — applied, 139/139 afterward. Adds `operational_details` JSONB and `operational_revision`, edit-history records/indexing/trigger, restrictions and RLS, archived/expired protection, transactional history, cleanup with parent enquiry/minimization where applicable. Field allowlist/category validation, `leads.update` permission, optimistic revision; original enquiry fields, consent and source immutable, no clinical-record edits. Legacy reads supported before migration; migrated values projected to directory/details/pipeline/communications. Runtime direct history modification, evidence and consent modification denied; anon/authenticated history access denied; unscoped runtime lead/history return zero rows. Category-specific 23 service intents and 11 partnership categories exercised with synthetic data; actual application batch-save path later verified revision 0→1 with rollback.
2. `supabase/migrations/20261223180000_welmity_manual_lead.sql` — applied, final 140/140. Adds distinct manual intake source, separate evidence, compatible manual consent version and owner-checked restricted creation function, transactional creation/audit/assignment. Previously reported SHA-256 `E8BC1CC9409473E9D144CA25DC10B57725B9659EC5782AE1F909779434F477C9` before execution. Restricted runtime could execute function; anon/authenticated cannot. No additional migration pending. No modification to already applied files permitted. Recheck actual migration history in future release if changing schema.

Historical isolated acceptance: previous G11 environment was `supabase_db_welmity-g11-local`, label `welmity-g11-local`, separate from production/Varada. Runtime role non-login and postgres could not SET ROLE; authorization preserved, temporary local login inheriting only restricted role used for rollback-only acceptance. All synthetic records and temporary objects/grants removed; isolated count restored to 53 original leads, zero manual records. No real production lead edited in tests. Do not repeat or provision this environment by default, per owner. It is historical evidence, not a required workflow.

## 10. Technical file and route map

Use actual repository and Git diff to confirm current file names/structure rather than guessing. Key paths from L14 reports (list intentionally not a substitute for the exact 44-file release diff):

- `src/app/admin/leads.tsx`, `leads.css`, `lead-cache.ts`, `lead-handoff.tsx`, `manual-lead.tsx`, `workspace.tsx` — lead UI, caching, modal, handoffs and creation.
- `src/app/admin/console-route.tsx`, `command-navigation.ts`, `command-shell.tsx`, `command-icons.tsx` — routing and shared shell/icons.
- `src/app/admin/amity-command.tsx`, `amity-leads-panel.tsx`, `amity-live-panel.tsx` — centralization; `communications-overview.tsx`, `whatsapp-dashboard.tsx`, `whatsapp-live-inbox.tsx`, `whatsapp-live-directory.tsx`, `whatsapp-experience.tsx` — communication integration.
- `src/app/api/welmity-admin/route.ts`, `src/lib/admin/db.ts`, `src/lib/admin/leads.ts`, `manual-lead.ts`, `lead-fields.ts`, `modules.ts`, `contact-directory.ts`, `contact-directory-db.ts`, `src/lib/lead-groups.ts`, `src/lib/server/whatsapp-directory-access.ts`, `src/lib/website-intake.ts` — protected operations, classification, original intake, projections. Inspect names and route contracts before editing.
- `src/components/choice.tsx`, `choice.css`, `amity-live-enquiry.tsx`, `builder.tsx`, `consultation.tsx`, `converter.tsx`, `estimate-sheet.tsx`, `planning-tools.tsx`, `preferences.tsx` — shared public form controls.
- `src/lib/photography.ts`, approved HERO-01 assets, `src/lib/amity-medical-server.ts` (known warning source).
- `scripts/test-l14-leads.mjs`, existing website intent/zero-cost/provider, MFA/role/recovery checks. Exact release comparison: `b397a9291c33aa653a4793868fcf0ea54712ebe2` to `01e745d020432346e4719428e7fc2fedb7aface5`. Use `git show --stat` / `git diff --name-status` for authoritative inventory. Do not stage generated `public/welmity-pdf` artifacts unless specifically required by current approved build process. Original unpublished work is not part of L14's 44 files.

Common local review routes (verify current route mapping rather than redirecting incorrectly):

- `http://localhost:3000/`, `/admin`, `/cost-planner`, `/second-opinion`.
- `/admin/workspaces/leads` default Overview, `?page=leads-overview`, `?page=leads-all`, `?page=leads-patients`, `?page=leads-hospitals`, `?page=leads-referrals`, `?page=leads-concierge`, `?page=leads-others`, `?page=leads-pipeline`, `?page=leads-followups`, `?page=leads-assignments`, `?page=leads-activity`, `?page=leads-retention`, `?page=leads-settings`.
- `/admin/workspaces/operations`; associated WhatsApp, Contact Directory, Email, Call Management and AMITY workspaces; verify current exact page query. Old AMITY enquiry-management URL `/admin/workspaces/amity-ai?page=amity-leads` redirects to Leads rather than duplicating management.

## 11. Worktrees and release history

Past isolated worktrees: `D:\welmity-l14r4-hero`, `D:\welmity-l14r5-retention`, `D:\welmity-l14r6-leads`, `D:\welmity-l14r7-consolidated`, final `D:\welmity-l14-final-rc`, original `D:\welmity`. At closure six worktrees were reported preserved; verify actual inventory with `git worktree list`. Prior dedicated port 3014 isolated candidate had missing `.env.local` and admin 503; owner explicitly preferred original port 3000 and stopped separate QA. Do not restart R7 cycle.

Chronology (summary): L14C.12 local website polish → L14C.13 patient/lead integration, free-tier AMITY protections and release investigation → homepage hero correction plus accidental retention Preview v2 incident → R4/R5/R6/R7 isolated work with build/config blockers → owner simplified to direct localhost workflow → dedicated Leads architecture and premium CRM → operational edit migration 139 → nine owner review issues (blank default, modal styling/workflow, central AMITY leads, manual Add Lead, four types, contacts/communications, dropdowns/time zones, row selection, cache) → three further corrections (explicit Save with dirty close, instant modal open, Others category) → manual migration 140 → Contact Directory archive/expiry fix and manual WhatsApp acceptance → clean 44-file release candidate and production publish at `01e745d...` → local main safely synchronized, public traffic enabled, maintenance hold lifted, lock retained, official L14 closure. No further L14 redesign or testing cycle requested.

## 12. Starting L13 in another account

Do **not** assume L13 is already defined or that all unpublished changes are L13; its exact scope is not established in this handover. Owner will instruct. Keep L14 production stable while working locally.

Suggested first action on Windows, via Cline: read this handover and existing docs, inspect `git status --short --branch`, `git log -1 --oneline`, `git worktree list`, fetch `origin` if authorized, compare local HEAD and remote and published deployment (docs-only commit may be ahead from this handover itself), inspect relevant current code; do not reset, stage, deploy, apply migrations or create backups as a preflight. Confirm localhost path/server and notable unpublished files. Summarize known baseline and ask the owner what they want L13 to accomplish. If a specific file or project scope is unclear, inspect authoritative docs/source instead of inventing.

### Copy-paste instruction for the next ChatGPT account

> I am continuing WELMITY from another account. Read this entire handover and remember my development instructions for this project. L14 is publicly live and officially closed. Do not redo L14, create QA infrastructure, or automatically deploy anything. Help me prepare focused Cline prompts using my existing Windows repo `D:\welmity` and localhost:3000. I will review manually. Preserve all current production functionality, private data and security safeguards, and my no-automatic-backups preference. When I send several issues, collect them until I ask for a single consolidated prompt. Confirm the current repository baseline, then wait for my L13 instructions.

## 13. Source and status references

- Project source: https://github.com/varadanexus/Welmity
- Current published code baseline: https://github.com/varadanexus/Welmity/commit/01e745d020432346e4719428e7fc2fedb7aface5
- Public site: https://www.welmity.com
- Netlify management: project `welmity-preview` (owner account required), published deploy identifier in Section 3.
- Local closure record: `docs/L14D5-L14D6-acceptance-checklist.md`.
- Historical source: owner-provided Cline reports and screenshots for L10–L14 in the preceding ChatGPT conversation, final report “WELMITY L14 — Fully Released, Operations Resumed, Local Repository Synchronized and Officially Closed.”

**End of handover. All instructions are to preserve the owner's approved release and continue only with the next explicitly requested work.**
