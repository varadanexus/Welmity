# WELMITY development roadmap V4.0 — controlling sequence

## M03.11 · Doctor Connect — mobile clinical workspace

M03.10.10.2 closed after 13/13 Owner checks. The Owner identified Hospital Affiliations as working. M03.11.1 and M03.11.1.1 are not fully accepted; remaining checks roll into M03.11.1.2. EMS coordinates care and assigns patients to eligible doctors at affiliated hospitals. Each subsequent phase requires separate authorization.

| Phase | Scope and prerequisites |
|---|---|
| M03.11.1 | External shell, identity and authorization foundations, EMS administration and revocable synthetic access (migration 216). See M03.11_DOCTOR_CONNECT.md. |
| M03.11.1.1 | Structural correction · Doctor Management → 06 — Portal & Communications. Dedicated Doctor Connect overview, Portal User Management with protected TEST controls, Applications & Requests and Communications. No embedded administration in Doctor Register; reuses migration 216. Owner acceptance pending. |
| M03.11.1.2 | Mobile-first clinical portal redesign; nine destinations, read-only context and unavailable clinical surfaces. Visual presentation rejected; superseded by M03.11.1.3. |
| M03.11.1.3 | Premium clinical UI refinement: branded header, authorized desktop search, navy sidebar, clinical Home cards and responsive mobile surfaces. No clinical activation. Owner visual and outstanding foundation acceptance pending before M03.11.2. |
| M03.11.2 | Free doctor registration and account onboarding, shared login audiences, invitations, duplicate resolution, evidence-based claims and EMS decisions. |
| M03.11.3 | Clinical dashboard and appointment interface foundations only; no patient access before M07. |
| M03.11.4 | Versioned professional profile, qualifications, specialties, corrections and credentials; EMS verifies evidence and registrations. |
| M03.11.5 | Hospital affiliations, bilateral confirmation, reasoned EMS override and eligibility revalidation. |
| M03.11.6 | Consultation schedules, leave and availability proposals after eligibility; no direct live changes. |
| M03.11.7 | Account security, session and notification foundations, preferences and language. |
| M03.11.8 | Integrated Doctor Connect acceptance, accessibility, privacy and security review. |
| M07 | Patient assignments, appointments, authorized medical records, video, clinical notes and prescriptions after clinical, consent and prescribing gates. |
| M08 | Follow-up and continuity of care. |
| M09 | Backend financial settlement integration, not doctor-facing finance. |
| Future | Android and iOS Doctor Connect applications using versioned authorized projections. |

This supersedes the previous M03.11.2–11 breakdown, not the enterprise roadmap. EMS retains account lifecycle and request queues, secure communications and consent, credential and document custody, licence expiry, independent professional verification, partnerships, restricted commercial terms, agreements, financial operations, audit and authorized reporting. Public profile approval, consent, eligibility, SEO delivery and withdrawal remain EMS/public catalogue responsibilities. No earlier release of M07–M09 work is implied.

## M03.10.7–13 · External portal delivery sequence

### M03.10.9 — Doctor management and affiliations · Owner acceptance pending

**Permanent synthetic practice standard · 1 January 2027.** Partner Connect, Doctor Connect, Patient Portal, Referral Partner Portal and future portals must use the owning EMS business records and workflows wherever applicable. Never create independent demonstration datasets to populate an interface. Require explicit synthetic classification, authenticated scope and branch isolation at the server; show an empty state when no eligible records exist. TEST activity must never confer operational eligibility, publication, messaging, patient access or commercial rights. Preserve historical requests, attachments and audit attribution.

Migration 211 supersedes the migration 210 directory. No automatic classification, affiliation or schedule creation. Owner explicitly confirms provenance when first linking the designated unclassified test identity. EMS saves TEST affiliations as non-confirmed records and TEST windows as non-active configurations. Re-save windows after changing their affiliation version. Previous fixture requests are historical only. See M03.10.10 for the subsequent request workflow scope.

1 January 2027 · Owner-authorized practice extension (migration 210). Existing seven-day designated synthetic grant only. All four Doctor Management pages use fictional TEST cards and simulated invitations without delivery. Private TEST proposals support drafts, submission, EMS correction, resubmission and decline. No operational grants, approval, master writes, booking, commercial activation or release. Use fictional information only; real authentication and expiry rules still apply. Acceptance pending.

1 January 2027 · Owner scope decision: Partner Connect branch doctor register, reviewed invitations, confirmed affiliations and consultation schedules. Doctor coordinators may propose affiliation and schedule changes for EMS review. Approval accepts a request for processing only. Doctor Management retains registration, bilateral evidence or authorized audited exception, schedule activation and eligibility. No Doctor Connect implementation, publication, booking or expansion of practice rights.

### M03.10.8 — Hospital Profile & Branch Management · Accepted and closed

Owner confirmed all eight final premium refinement checks passed, including the consolidated corrections. Baseline `de434d7e031a3cebba76161b01c53420ea7b55c6`, Netlify `6b376aa1a490b066c2d1b6d6` Ready. The earlier Hospital Profile 409 did not recur; its exact cause is unconfirmed.

Migration 207 extends Partner Connect request revisions and the registered hospital Drive path. Ten private workspaces, including branch intake, section comparisons, protected media, corrections, withdrawal and Owner review. Practice proposals stay private and never mutate the genuine Register. Registration, access, independent credential verification and release remain separate. No new public routes or SEO changes.

Acceptance scope: check responsive cards, scoped branch search, draft recovery, duplicate and stale handling, correction and review, immutable evidence, fictional file uploads and TEST preview. Limits: branch intake is not provisioning; legal and shared directory corrections need manual EMS reconciliation. Supplementary proposal-only fields and portal media do not replace existing authoritative records. Private preview is not publication parity. No malware service; existing Drive limits apply. No downstream milestone started.

### M03.10.8.1 — Hospital Management Workspace Access Correction · Accepted and closed

Corrected the shared Partner Connect institutional projection. Migration 207 called EMS-only `site_index`, `site_links`, `site_contacts` and `site_managers` views from an external browser-session RPC; those guarded views require `welmity.register_session`, so every authorized institutional read returned no row and the client reduced the failure to “Section unavailable.” Migration 208 uses the same authoritative base tables inside the existing security-definer projection, without changing the external membership gate or synthetic rights. The API now returns safe access/session/scope/service/timeout states, the institution client preserves loaded content during recoverable failures and offers Retry, and Hospital Management navigation follows the requested ten-entry order. M03.10.8 remains acceptance-pending; M03.10.9 is not started.

### M03.10.8.2 — Partner Connect & EMS Portal Management Premium Usability Upgrade · Accepted and closed

Owner completed the prior manual testing round and authorized one coordinated usability correction. The permanent external-portal standard now uses reusable WELMITY navy/teal/gold primitives, clearer status language, responsive cards, actionable empty states and fixed-header/scrolling-body/fixed-footer modals. Partner Connect and future external portals retain server-side authorization while hiding inaccessible or unreleased navigation entries by default. EMS Partner Connect management now presents users, hospital-grouped requests and communications with branch context, synthetic indicators, real authorized counts and clearer next actions. Partner request histories and portal request histories retain one prominent entry per actual request while preserving every revision. Hospital Profile sections use section-specific explanatory layouts, the dashboard prioritizes current actions and scoped metrics, guided forms present the three existing workflow steps, and Public Profile Preview uses approved published facts separately from private register and pending proposal information. No migration was necessary; existing APIs, requests, revisions, attachments, permissions and security boundaries remain authoritative. This release remains acceptance-pending; do not start M03.10.9.

### M03.10.7.1 — Partner Connect Header & Request Attachments · Accepted and closed

Owner confirmed all 10 manual acceptance checks passed.

Shared external masthead uses EMS presentation only. Migration 206 binds support drafts to the registered Healthcare Network hospital/branch identity, then Communications / Request ID / Attachments. Private Drive only; five distinct files per request, 2 MiB each, 25 reservations per author per rolling day. No patient data. Practice files must be fictional. Review through Owner-authorized Applications & Requests or Communications, including submitted revision snapshots. Office previews are text extracts; format checks are not malware scanning. Removed or abandoned draft-only registrations may be quarantined after 30 days under retention review; no automatic provider disposal. Manual acceptance: responsive navigation, upload/retry, draft recovery, correction/resubmission, historical integrity, scope isolation and retention.

M03.10.7 — Premium reusable portal UI and architecture. Owner manual acceptance pending, including prior external authentication and administration milestones. Shared external gateway, scoped session reads, reusable shell, design tokens, page registry and existing Partner Connect workflows. Migration 205 extends authorized reads only. No change to EMS, synthetic grants, OTP spending, publication or patient access. Navigation labels and unavailable states are not implemented services.

| Next milestone (planned, not accepted) | Remaining authoritative integration |
|---|---|
| M03.10.10 / .1 — Advanced Partner Connect Request Workflows and EMS Review Experience | Guided category editors and scoped schedule proposals. Owner manually exercised submission, correction, resubmission, decline and revision history after the visibility fix. See `M03.10.10_REQUEST_WORKFLOWS.md`. |
| M03.10.10.2 — Partner Connect Navigation & UI Refinement | Accepted and closed January 1, 2027. Owner confirmed 13/13 manual checks passed. Authorized URL restoration, EMS hospital summaries and ticket registers, structured consultation cards and on-demand submission history. Migration 215. |
| Deferred — Partnerships, agreements and documents | Executed versions, controlled media, commercial access and secure document lifecycle. Not started under the revised M03.10.10 scope. |
| M03.10.11 — User administration and account security | Delegated user requests, authorized professional profiles, roles, sessions and security history. |
| M03.10.12 — Operational workflows and module integrations | M03.12 notifications and secure messages, M04 packages/pricing, M07 referrals, opinions, quotations, appointments, admission and discharge, M08 continuity, M09 invoicing, payments and settlements. |
| M03.10.13 — Dashboard, reporting and consolidated acceptance | Authorized operational, conversion, referral and financial reporting, responsive and accessibility review, isolation and Owner acceptance. |

Every listed capability must ultimately use its owning service, never a parallel portal master. Reuse the shell and authentication gateway across doctor, patient, referral, travel and service portals only when their respective account and data policies are available.

## 31 December 2026 · M03.10.5 — Dedicated Partner Connect Administration · Owner acceptance pending

Hospital Management → 05 · Portal & Communications: Partner Connect, Portal User Management, Applications & Requests, Communications. Owner-only pages use the existing EMS access catalog, Command Centre and search. Section 06 retains Reports & Analytics. No new delegated authority, publication path or messaging service. Contact feedback and existing approved doctor invitation actions only.

Manual acceptance: Owner → Hospital Management → 05 · Portal & Communications → Portal User Management → Create test user. Supply a fresh controlled real mailbox and an audit reason. Issue the one-time key securely, then use /login → First-time user with the same address, key and genuine email code. Use fictional practice content only. Seven-day non-renewable grant on the designated synthetic hospital; account, dashboard, profile proposals and contact requests only. No production scope, approvals, patient data, commercial rights or verification. Suspend or revoke in the same register. Real OTP limits apply.

Migration 204 links synthetic classification to the existing login and membership model, adds bounded Owner reads, preserves the live portal gate and locks shared WhatsApp rates after OTP reservations. Authentication is a subset of template reservations; operational and authentication estimates are not provider invoices. No budget changes. Previous acceptance gates remain open. M03.11 not started.

## 31 December 2026 · M03.10.4 — Unified external WhatsApp OTP · Owner acceptance pending

Direct Twilio Content delivery through the existing approved English `welmity_otp` authentication template, not Verify, campaigns or freeform. Verified numbers only for sign-in and reset. Activation first requires registered email, invitation key and email proof; optional WhatsApp proof binds the mobile at completion. Account changes require a live operational session, password and new-number code, then revoke sessions. No manual verification override. Email and applicant boundaries, public shell, workspace authorization and independent EMS authentication retained.

Migration 203 (`20261231235900_external_whatsapp.sql`) binds mobile challenges and adds private metadata-only reservations under existing daily, recipient and monthly spending controls. Five-minute WhatsApp expiry matches the template; five attempts and 90-second cooldown. Review controls and provider outcomes under Partner Connect → Requests & activity. January 2027 IST budget missing at inspection: delivery must stay paused until separately authorized. Twilio subaccount balance not available. No spending changes or test messages. Owner to review delivery, expiry, replacement, recovery, isolation and responsive UI. No automated QA, local build, lint or typecheck. Previous acceptance gates unchanged; M03.11 not authorized.

## 31 December 2026 · M03.10.3 — Premium external authentication, activation and recovery · Owner acceptance pending

Shared public shell and compact gateway: password sign-in by registered email or independently verified E.164 mobile, email OTP, first-use key + registered email proof, password reset with session revocation and notification, independent applicant verification and existing live workspace resolver. Remember me persists only the secure session cookie within the existing 8-hour maximum and 30-minute idle limits. No new portal, provider approval, membership grants or EMS authentication changes.

Migration 202 (`20261231235500_external_activation.sql`) extends the existing principal, login, challenge, browser and attributed event model. Salted scrypt, 15-character minimum, bounded attempts, 10-minute codes, 90-second resend interval and five-minute single-use completion grants. Owner Partner Connect controls include invitation replacement, credential reset, session revocation and documented independent mobile ownership checks. Optional activation mobile remains pending until confirmed; it is not WhatsApp consent.

Use the released transactional ZeptoMail provider and existing limits with metadata-only reservations. Public status is intentionally non-enumerating; provider acceptance is not inbox delivery. WhatsApp unavailable: no production WELMITY_TWILIO_VERIFY_SERVICE_SID, confirmed external authentication template release or charge authorization. No fallback messages. No automated QA, local build, lint, typecheck or test delivery. Owner to review real authorized activation, recovery, email delivery, mobile verification, expiry, revocation, workspace isolation, applicant separation, responsive layout and languages. Earlier acceptance gates unchanged. M03.11 not authorized.

## 31 December 2026 · M03.10.2 — Unified Login Public Website Layout Integration · Owner acceptance pending

Reuse SiteShell for the login card, category choice, registration, recovery and applicant registration/tracking view. Keep operational dashboards and EMS independent. Account controls reuse resolved session state. English forms use neutral sign-in copy and “Registered email address”; other language choices open published website homepages, not translated access routes. No change to indexing, authorization, migration 201 or dependencies.

Owner to review desktop/mobile controls, language links including RTL, card presentation, legacy entry, registration, tracking, recovery, routing and sign-out in production. No automated QA, local build, lint or typecheck. M03.10 and M03.10.1 remain acceptance-pending. M03.11 not authorized.

## 31 December 2026 · M03.10.1 — Unified external gateway · Owner acceptance pending

`/login` is the external entry point; `/login?register=choose` lists categories and `/login?register=hospital` starts or resumes the free applicant workflow. Public shell links use the current language and session status. Only Partner Connect is active. Preserve the legacy hospital registration fragment and allowlisted portal intentions. Use the existing verified external session and live explicit membership grants, not an EMS token, arbitrary redirect or email match. Single workspace continues directly; multiple scopes require selection. Remember email only by opt-in. Key recovery is assisted through WELMITY after independent verification. No schema migration, provider change or EMS authentication change. Publication authorized before manual review; no agent QA, builds, lint or typechecks. Check desktop/mobile, RTL, applicant isolation, code expiry, scope choice, revocation and recovery. M03.10 remains acceptance-pending; M03.11 not started.

## 31 December 2026 · M03.10 — WELMITY Partner Connect · Owner acceptance pending

Production publication authorized before acceptance. `/portals/hospital` and `/portals/hospital#register` are private/noindex application surfaces. Migration 201 (`20261231235000_partner_connect.sql`) adds private partner authentication, requests, grant rights, PDF intake and event history over existing principal/membership and provider identities. No backfill, automatic grants, clinical changes, signing or publication. Email code for applicants; individual EMS-issued key plus email code for representatives. Eight-hour maximum / thirty-minute idle session, 180-day explicit scoped grants; organization access never expands into branch grants. Enable only registered genuine sites. Confirm representative authority independently and distribute keys out of band. Owner-only Hospital Management review and provisioning. Requests and submissions do not grant access.

Acceptance: review free application, correction and duplicate handoff, scope separation, draft recovery, conflict handling, suspension, key rotation, revocation, frozen agreement access, document integrity, contact routing, doctor invitation and attributed history. Preserve all synthetic records as non-operational. No agent QA, local build, lint or typecheck. Deployment status is not functional acceptance.

Limits: registration approval reuses or creates an EMS intake, not a verified provider. Other approvals are processing decisions: apply in the existing owning register. Doctor invitations are Owner-released emails after review; registration and bilateral evidence/override stay in Doctor Management. Publicly released eligible doctors only in search. Partner PDFs (512 KiB, eight/site/day) are private submission evidence, not automatic Drive filing or malware clearance. Only digest-matched executed text with embedded terms, not private signature artifacts. Communications use manager-routed requests rather than employee addresses or mailbox access. Future clinical and financial services disabled. Stop after M03.10 publication. M03.11 not started.

## 31 December 2026 · M03.9 and M03.9.1 formally closed

Owner manual acceptance recorded on instruction to proceed to M03.10. Publication confirmed through GitHub and Netlify (8657a00a and 46f8f8e0). Diagnostic record inspection was read-only. No automated QA, local build, lint, typecheck or agent acceptance run claimed; individual manual scenarios and coverage not reported. Earlier holds and review checklists below are historical, not test results.

## 31 December 2026 · M03.9.1 — Doctor specialty catalogue correction · Accepted

Registration and clinical claims share a searchable selector and slug reconciliation. General Medicine maps to General & Internal Medicine. Preserve unmatched declarations until explicitly resolved; block verification while unresolved. Review primary/additional duplicate prevention, unrelated amendments, retained subspecialties, validation recovery and attributed Field / Previous / New history. No migration or record backfill. M03.10 remains on hold.

## 31 December 2026 · M03.9 — Advanced Doctor Operations · Accepted

Forward migration 200 (`20261231230000_doctor_operations.sql`) extends existing child records, with append-only private evidence events and revision-bound network decisions. No data backfill. Preserve migration 199. Doctor Management now covers Qualifications & Registrations, Specialties & Clinical Expertise, Hospital Affiliations and Consultation & Availability. Hospital profiles link to the scoped branch register. Clinical claims are versioned intake amendments, not a second doctor master.

Owner review sequence: inspect the unchanged submitted record first. On authorized genuine cases only, check independent identity, credential and claims reviews, professional approval, bilateral EMS evidence (distinct reviewers and evidence versions) or attributable override, amendment/reset, branch reciprocity, schedule eligibility, conflicts and exceptions. Check Full/Custom/No Access, assigned scopes, restricted evidence and stale revisions. Verify responsive register and silent refresh. Windows are individual weekly records with dated exceptions and a bounded 366-day span; never booking inventory. Uploads are not approvals. No portal, public release, patient or payment activation. M03.8 full functional acceptance is separate. Stop before M03.10 pending Owner acceptance and authorization.

## 31 December 2026 · Permanent compact EMS register standard (all modules)

Lead with a bold teal/navy, keyboard-operable entity name opening the authorized profile. Put the smaller permanent reference below; fall back to the reference if the name is hidden. For partnerships distinguish hospital, relationship reference and scope. Reuse only authorized list thumbnails or an entity icon, never confidential originals. Avoid redundant Open controls and group headings. Keep concise location and primary status indicators inline; disclose secondary statuses, assignments and timestamps under More details. Respect visible columns. Use compact spacing, subtle hover/focus borders and natural wrapping at every container width.

Use `useSelectionMode` and `SelectionTools` for selectable registers. Default to Select only; reveal aligned independent checkboxes, Select page and live count in selection mode. Show authorized bulk actions only with a selection. Preserve limits, confirmations and revision checks. Done clears selection and related previews. Never bind profile opening to the whole row. Preserve specialized permission matrices and complex operational workflows where generic conversion is unsafe.

**Premium Compact Register Refinement formally closed — Owner confirmed all 10/10 manual acceptance checks passed.** Preserve this design and selection standard. Owner confirmed WLM-DR-000001 revision 2 submitted, verification pending, awaiting affiliation, portal disabled and unpublished. M03.9 authorized; manual acceptance pending. M03.10 remains on hold. This supersedes earlier phase holds.

Use `RegisterRow` in `src/app/admin/responsive-register.tsx` inside an accessible `.er-list` for new registers. Pass stable record keys, authorized visible field keys, labels, renderers and existing actions. Group identity (name, reference, designation), profile (specialty, location, classification), independent lifecycle states and management (employees, revision, updated). Use native disclosures for secondary fields. Never enumerate raw records or fetch restricted details for layout.

Size against the available container, not viewport or sidebar state. Wrap tools, labels, values and actions; stack groups as width contracts. No sideways scrolling, clipping, ellipses as the only representation, or shrinking type to fit. Preserve keyboard focus, accessible names, configuration, search, filters, sorting, paging, selection, exports and opening. Keep refresh/cache, scroll ownership and unsaved edits independent of layout. Review wide and narrow containers, both sidebar states, long values and keyboard use during Owner acceptance.

## 31 December 2026 · M03.7 and M03.7.1 closed · M03.8 manual acceptance pending

Owner confirms manual functional acceptance of M03.7 agreement execution and confidential documents (including reuse and frozen evidence) and M03.7.1 Employee Access authorization correction. This supersedes earlier pending entries. Functional closure is not a security certification: exhaustive negative authorization, concurrency, direct Drive access and external signature authenticity remain unverified. Application retention and hold controls cannot constrain an independent storage administrator.

M03.8 covers Doctor Management overview and register only. No automatic credential or affiliation confirmation, portal entitlement or publication. Stop before M03.9 pending Owner acceptance.

## 31 December 2026 · M03.6 closed · M03.7.1 Owner acceptance pending

Owner demonstrated versioned commercial proposals, independent review clearances, agreement preparation, final review, lifecycle transition, renewal scheduling and previous/revised audit comparisons. This supersedes earlier M03.6 pending notes; no unperformed checks inferred. Preserve synthetic revision 11 and all eight commercial versions.

Hospital sidebar restructured around authorized implemented views. M03.7.1 introduces draft agreements and classified document metadata, immutable revision history and retention controls. Confidential Drive transfers blocked pending verified private custody. No signing, execution or activation. See M03 blueprint. M03.7.2 requires Owner acceptance.

## M03.6.3 — Guided Partnership Save Feedback & Validation Correction · Owner acceptance pending

Confirmed save receipts, viewing mode after persistence, contextual validation and temporary calculator inputs. Source only. M03.6 remains open; stop before M03.7.

## M03.6.2 — Partnership Pipeline Responsive Layout Correction · Formally closed 31 December 2026

Owner passed all five production checks on `05edd84611f07a3b411afa4b18aab34209dfe658`: four groups without horizontal scrolling, responsive stacking, independent collapse/expand, cards/counts/filters/actions, and Register-only visible columns.

## M03.6.1 — Premium Guided Partnership & Commercial Management Experience · Owner acceptance pending

31 December 2026. M03.6 acceptance paused for a usability enhancement. Five phases, 14 guided sections, contextual editing, version comparison, structured tiers, illustrative calculator, Kanban and embedded hospital Phase 3 summary. Source only; retain 192 migrations, existing identifiers, records and the execution boundary. M03.6 is not closed. Stop before M03.7.

## M03.6 — Advanced Hospital Partnership Management & Commercial Arrangements · implementation / Owner acceptance pending

Phase 3 scoped relationships, negotiations, confidential commercial versions, illustrative calculations, preparation references and renewal tracking. Forward migration `20261231060000` extends private EMS structures without data backfill. No execution, e-signature, document storage, financial posting, automatic communications or publication. Stop before M03.7.

## M03.5.9 — Guided Hospital Onboarding & Lifecycle Experience · Formally closed 31 December 2026

Owner passed all 12 production acceptance checks on `7be12ebb03afb05f6feab58ece725905e40b7cfa`. Preserve all twelve steps, the 108 accepted Outreach prospects and subsequent authorized revisions.

Upgraded the existing hospital desk in place: numbered registration, persisted requirement progress, resumable drafts, section-specific editing, scoped verification and final review. Independent submission, verification, partnership, portal and publication decisions. No migration or historical rewrite.

## M03.5.8.3 — Outreach profiles and history · Closed with M03.5.8

Owner passed Overview and Register; Pipeline rendered. Opening a profile failed because the revision SQL accepted one parameter but received two. Register and Pipeline now use a single scoped profile read. Activity and History request separately authorized, retryable pages of 20 revisions with bound offsets, without replacing edits. Consolidate duplicate reads per input, reject incomplete candidate sets above 500 per source, retain revision checks and distinct-campus review. Keep the eight-second statement timeout, scoped cache and silent refresh. No migration or recovery write. Production baseline: 108 prospects, 108 revisions, WH-001 through WH-108 present, WH-065 recovered as WLM-PR-108. Owner to confirm both entry points, history and authorized actions.

## M03.5.8.2 — Outreach overview availability · Closed with M03.5.8

Resolve the authorized organization date once for overview metrics and outside per-row reminder comparisons. Keep the eight-second database limit, existing access checks and M03.5.8.1 campus matching. Load only the active view; retain authorized results during background refresh and offer retry on failed reads. No migration or record recovery. Baseline: 107 prospects, 107 revisions, WH-065 absent. Owner to check Overview, Register, Pipeline, profile and prospect actions, and import before closing this milestone.

## M03.5.8.1 — Outreach import conflict correction · Closed with M03.5.8

Preview and commit compare campus identity, not shared communication routes. The previous workbook preview missed a city/area match that appeared after an earlier row was inserted. Show matching records and fields, distinguish shared localities from premises, and require review of ambiguous matches. Preserve exact and registered-campus guards. A reviewed link records the source identity in the existing prospect revision history, without replacing its details. Failed-only review and retry retain prior outcomes while the modal is open. For an earlier import, reopen the workbook and leave exact matches skipped. No consent, verification, registration or publication follows from importing.

## M03.5.8 — Hospital Outreach & Acquisition · Formally closed 31 December 2026

Owner confirmed all 12 manual acceptance checks passed, including the correction releases through M03.5.8.3. Accepted import: 108 prospects including WH-065. Earlier pending notes below are historical, superseded by this closure.

Migration 191 adds private campus prospects and attributed revisions. Hospital Management → Hospital Outreach contains the dashboard, register, pipeline, import review and draft registration handover. The Owner imports the directory manually; existing providers, classifications, files and communication permissions stay independent. Review scope isolation, duplicate decisions, reminders, channel handoffs, conversion and historical linkage before acceptance. M03.6 and M03.7 remain separate future work.

## M03.5.7 — Protected Owner profile · Owner acceptance pending

The signed-in primary Owner can use Edit My Profile or User Management → Administrator → Profile → Edit Profile. Migration 20261231010000 binds saves to the active Owner session, checks the profile revision and records changes without rewriting earlier audits. Login username and professional mobile changes require sign-in within ten minutes. Login email, security mobile, recovery, MFA, UUID, role and staff assignments stay protected.

The EMS uses the saved display name, professional directory details and designation for new branded correspondence. Hospital event titles use only profile revisions already effective at the event or the dated organization assignment. Portraits require approval for the existing shared Corporate & Administration Drive folder. Replacement or removal detaches the previous portrait without deleting registered Drive files. Manual acceptance remains with the Owner. M03.6 has not started.

## M03.5.6 · Hospital workspace corrections · Owner acceptance pending

Migration 189 and the [M03 blueprint](WELMITY_M03_BLUEPRINT.md) cover shared completeness calculations, explicit Synthetic and QA exclusions, employee attribution, scoped field comparisons, transaction-based history and organization-local timestamps. Preserve WLM-HSP-000002 and all Drive assets. Final manual acceptance remains with the Owner. Stop before M03.6.

## M03.5.5 · Hospital Management final refinements · Owner acceptance pending

One coordinated EMS release with migration 188, following the M03.5.4 removal safeguards. See [M03 blueprint](WELMITY_M03_BLUEPRINT.md) for scope and Owner review. Existing hospital records and Drive assets are retained. Registration records source independently of verification. Commercial work remains unchanged. Do not start M03.6 before manual acceptance. No new public publication, portal grants or confidential uploads.

## M03.3–M03.5 · 29 December 2026 · Hospital Management · Owner acceptance pending

The [M03 blueprint](WELMITY_M03_BLUEPRINT.md) §11 controls this consolidated EMS release. Include the deferred M03.2 adapter (`16e39996`) and forward migration 184. Hospital register, free EMS intake, qualified CRM conversion, site operations and private credential review only. No public registration, portal login, catalogue publication or SEO expansion. M02 and CC01 remain closed. Stop before M03.6.

## CC01 · 29 December 2026 · Central Command Centre · Closed

Standalone `/admin` experience upgrade, not M03. The existing department registry and employee permissions drive dashboard, grid, list, quick actions, group filters and navigation. Only display preferences and workspace identifiers are saved locally per employee; reassess them against the visible registry on return. Clear a browser profile before reassigning a shared device.

The authenticated dashboard read separates scoped live lead, callback and follow-up aggregates from account checks, selected audit activity and Owner live WhatsApp status. Account checks cover active non-QA users needing a password change or email verification. Security alerts count selected personal exhaustion or uncertain-notice events over 24 hours, not unread mail. Inbox enablement is configuration, not provider uptime. Zoho page counts and delegated WhatsApp records are not promoted to global totals. No synthetic registers, remote provider refresh, new polling, migration or new task system. Summary failure is not a zero. Performance goals are not measurements.

**Owner accepted all 10/10 manual checks.** Production commit `33163959` (`33163959deb8dca68ba86acdc1c5b468434ae257`), Netlify deployment `6b341090b31a34f5a01f51d6`. CC01 is formally closed.

## M02.15 · 29 December 2026 · Search & SEO closed

**Completed, published and Owner-accepted.** The Owner passed all 10 manual checks on M02.14J.1 (`ae6a8243`), including all 14 views, initial loading, cached navigation and all 1,300 published URLs across 10 languages. Automatic daily Google and Bing reporting is enabled. [Release record](WELMITY_SEARCH_RELEASE.md) governs M02 status over earlier checkpoints below, including local-only, English-only, CSV-only and acceptance-pending notes. Retain operational safeguards; do not replay historical activation steps.

Microsoft Azure Translator is explicitly deferred, not a closure blocker. Search-engine inclusion, rankings, traffic and earned links remain ongoing outcomes. M03 planning does not reopen M02.

## M02.14C.2D · 29 December 2026 · Google reporting finalization

Owner-approved reporting architecture: native Google Search Console access plus EMS CSV import. Search Performance now links directly to the exact `sc-domain:welmity.com` dashboard, explains native export and normalized-template handoff, previews and validates bounded imports before writing, reports imported coverage and incomplete-result labels, and uses America/Los_Angeles calendar dates across daylight-saving transitions. The existing Google API adapter remains server-only and disabled; automated synchronization is explicitly deferred because no suitable credential-isolation boundary is available. Existing permissions, retention, storage bounds, duplicate upserts and audit events remain unchanged. No new credentials, privileges, migration, Cloudflare Worker, paid service, IndexNow change or Bing integration. Production publication and manual Owner acceptance are required for this scoped workspace update.

## M02.14C.3 · 29 December 2026 · Bing Webmaster reporting finalization

Owner-approved Bing architecture follows the same deferred-automation boundary: native Bing Webmaster access plus EMS CSV import. Microsoft’s OAuth flow requires a client ID, client secret and refresh token with `Webmaster.read`; it provides no credential-isolation boundary for the current Netlify/free infrastructure, so the Bing API adapter remains disabled. Search Performance defaults to CSV for deferred providers while retaining API selection for historical cached observations. Bing has native-dashboard instructions, a normalized template, no-write preview, bounded validation, coverage/last-imported-date reporting, comparisons and explicit incomplete/missing-data labels. Bing dates remain provider-exported calendar dates and are not converted using Google’s Pacific calendar rules. No credentials, paid services, privilege expansion, migration, IndexNow change or M03 work.

## M02.14C.1C · 29 December 2026 · released and conditionally activated

Production commit `c89207bf74cb5f7e6c1b3b22c37e5c19d9313238` is published as Netlify deployment `6b337fdb75c248ab4b8269ba`. The event-triggered `search-publication` function and scheduled `search-recovery` function are present in the production manifest. The public key endpoint returns 200 with the published deployment ID; the sitemap contains exactly 15 English release URLs; the retired public delivery route returns 404; the preview deploy URL rejects the key endpoint. The existing database delivery switch was enabled only after these gates passed. No shared signing credential, public delivery handler, new role or migration. No Google integration or M03.

## M02.14C.1 · 29 December 2026 · IndexNow activation blocked

Owner authorized IndexNow for the 15 English URLs only. Migration 171 is installed (177 total). Netlify reports no configurable variable scopes on this account. Production context alone does not meet the Functions-only requirement in the release guide §3. Keep delivery disabled pending a no-cost resolution; no submission, acceptance, Google integration or M03 authorization implied.

## M02.13 · 29 December 2026 · private search intelligence (local only)

Owner-authorized continuation of M02.12. Thirteen Search & SEO pages: add Search Performance, Backlinks & Outreach and Competitor Intelligence. Migration 176 follows 175; 171–176 remain unapplied. Optional Google/Bing reads disabled, separate CSV reporting, scoped aggregate organic tags, private M02.4 research and manual outreach. No public changes, provider-account checks, automated QA or acceptance. Preserve 15 English indexing-eligible paths, `releasedLocales=[]`, IndexNow off, clinical and consent holds. See the M02.13 release checklist. **Stop before M02.14.**

## M02.12 · 29 December 2026 · Search & SEO (local implementation only)

Supersedes earlier sequencing notes to stop before M02.12, not any acceptance or publication hold. Ten EMS pages: Overview, Page SEO Manager, Keywords & Opportunities, Technical SEO, Content Intelligence, International SEO, Search Indexing, Structured Data, Redirect Management and Settings. Uses employee grants, source adapters, public policy, sitemap, graph and the existing delivery ledger. Legacy website SEO proposals remain separate. Migration 175 proposed after 171–174; none applied here. No live indexing observations or automated verification. Review the M02.12 release checklist before any activation. English allowlist unchanged (15), no locale release, no IndexNow activation. **Stop before M02.13.**

**Permanent authorization standard (L13D.2I).** Preserve the current teal-and-white console and shared authoritative presentation for all workspaces. Only the authenticated Primary Owner appoints and revokes delegated Administrators; ownership is never delegated. Every implemented business operation needs a granular server permission. No Access excludes the page or module; Custom Access selects actions individually; Full Access includes all applicable delegable operations and full authorized scope. Keep record visibility, sensitive fields and actions distinct. Employee status must not override authorized functionality except for genuine resource, security or operational requirements. This applies to every future module. This standard is not a release or acceptance record.

**Permanent KPI and data-visibility standard (L13D.2I).** Every KPI, metric, counter, chart, report, notification, search result, quick action, badge, pending indicator, AI summary, export, background refresh and cached projection has an explicit authorization relationship to its source page, operation, record scope and sensitive fields. The server must authorize before querying, aggregating, caching or returning the source data. Unauthorized source information is never sent to the browser, even when a client would hide it. Unauthorized widgets are omitted rather than rendered as locked, zero-valued or empty placeholders; remaining authorized widgets reflow normally. Aggregates use only authorized and correctly scoped records, and are omitted when a mixed-source result is not meaningful. Permission changes and revocations invalidate authorization-dependent caches and stale projections. A workspace with no accessible pages is absent from ordinary navigation and discovery. Personal account and security information remains available only through its independent personal entitlement.

**Permanent EMS architecture (L13D.2H).** Every implemented page uses the authoritative Administrator presentation for all authorized users. Server-enforced permissions determine navigation, accessible records, visible fields and operations. Use scoped data adapters, never separate inferior employee interfaces. Future modules must follow this standard from their first implementation.

**L13D.2H source status · 26 December 2026.** Shared WhatsApp, mail, AMITY summary, document explorer and case controls use scoped readers. Role saves separate WhatsApp and catalogue activation. Migration 152 remains installed; optional Inbox enrichment is only in `docs/migration-proposals/L13D-2H-unified-workspaces.sql`. Advanced action parity, compilation, runtime authorization checks and Owner acceptance remain open. No release changes.

## Permanent architecture · primary Owner (L13D.2E)

Every current and future EMS module must resolve primary Owner authority from the existing authenticated server session, active user and protected `roles.is_owner` relationship. Never infer it from names, client flags or request data. No subordinate can acquire, restrict, demote, deactivate, suspend or delete the Owner. Protect against accidental self-lockout.

Apply Owner authority before employee RBAC, approval, expiry, delegation, hierarchy, resource, record and field filters across navigation, actions, services, APIs, RPCs, search, exports, dashboards and reports. The Owner manages every workspace, record, field, financial and operational view, role, staff lifecycle, organization, assignment, configuration and release control without self-assignment. Employee-only projections are not the Owner's management path. Disabled providers must retain management access, never imply dispatch readiness.

Preserve authentication, MFA, live sessions, reauthentication, audit, concurrency, data integrity, patient consent, privacy, legal obligations, provider authentication, budgets, emergency stops, duplicate prevention, uncertain submission and receipt settlement. No implicit release or onward delegation. Require integrated Owner and subordinate acceptance at every release.

## Permanent EMS authorization and administration standard · L13D.2G

Select role → module → page actions → Save changes. One reviewed transactional save activates authorized grants without a second approval. Keep creation, rename, duplication, archive, restore, counts and bulk selection in the teal-and-white page matrix. Keep history and exceptional restrictions contextual. Legacy pending roles are not activated by installation. Require explicit Owner review for conversion. Preserve audit, freshness, ceilings and concurrency.

All current and future EMS modules must use the same authoritative registry and live effective permissions for navigation, search, actions, APIs and database enforcement. The authenticated primary Owner is unrestricted by employee policy. Explicit resource restrictions narrow employee access; provider safety and operational release are independent of RBAC. User Management uses one searchable employee register with contextual actions, not parallel lifecycle panels. Only the Owner performs deployment and manual acceptance. This standard supersedes earlier conflicting UI and approval workflows.

**L13D.2D.1A — 26 December 2026 · READY FOR OWNER PREFLIGHT (static review only).** Role creation now verifies trigger initialization without private writes. Invitation completion rechecks issuer authority; Drive and EMS scope reads lock the reviewed rows. The 7F order is unchanged. SQL is unapplied; live compatibility and integrated acceptance remain mandatory. Production invitation delivery, employee WhatsApp sending and delegated campaign execution remain disabled.

**L13D.2C.7F — Static reconciliation, 26 December 2026.** Eight review proposals and selected application contracts reconciled against 143 local baseline files through `20261224130000`. See `D:\welmity\docs\migration-proposals\L13D-2C-7F-installation.md` for order and release gates. Unapplied; no live schema, privilege, RLS, concurrency or integrated acceptance sign-off. Production invitations, employee WhatsApp sending and delegated campaign execution remain closed. No deferred migration is part of this sequence.

**L13D.2C.7E — Existing EMS delegation (source changes; not released).** Administration → Users manages expiring, versioned per-employee register limits; role grants, page policy and existing domain controls remain ceilings. Covers CMS slots, media/SEO/settings records, catalog and linked registers, pricing, synthetic operations and standalone contacts. Live leads and patient coordination use native assignee/coordinator scopes. Added lead contact, creation, call outcome, archive and bulk permissions, scoped call/follow-up metrics and local AMITY lookup. Meetings and Notification Studio remain foundation placeholders; no new delivery or provider features. `docs/migration-proposals/L13D-2C-7E-ems-access.sql` is unapplied. No automatic register grants. Database compatibility, RLS/privileges, runtime coverage and integrated acceptance remain outstanding.

**L13D.2C.7D — Documents (source proposal).** Owner-managed employee operations, assigned/full/none scope, expiring registry and primary-mailbox resources. Existing Drive policy, nested denials and provider gates remain ceilings. Requires reviewed mail and document proposals, explicit grants and integrated acceptance; no automatic legacy grants.

**L13D.2C.7C — source / review proposals only.** Campaign workspace and resource administration, reviewed authorization holds and WhatsApp operational delegation reconciled. Owner execution and receipt settlement remain separate. Employee sending and delegated campaign execution remain disabled pending separate approval and runtime acceptance.

## L13D.2C.7B.1 — Staff lifecycle and organization administration · 26 December 2026

**Source only; unapplied and unvalidated.** Staff register invitations use reviewed business-admin scope, post-commit delivery, single-use completion and retry on the existing inactive account. Delivery remains development-only. Review `L13D-2C-7B-staff-organization.sql` after business roles and baseline organization SQL: assignment triggers cover both writers alongside existing effective-date cycle validation. No deferred authorization profiles enabled.

## L13D.2C.7A — Email administration completion · 26 December 2026

Source implementation adds expiry-aware employee mailbox assignment, independent read/send flags, owner employee/mailbox search, effective assignment display, shared mailbox scope checks, and fail-closed RPC probing. Zoho credentials, provider operations, audit behavior and employee sending gates remain unchanged. The proposal remains unapplied and no runtime validation was performed.

## L13D.2C.5 — WhatsApp and campaign operational delegation · 26 December 2026

**Open, source only. Not installed, runtime verified or accepted.** Assigned-only/full-workspace WhatsApp checks, independent campaign permissions, searchable campaign authority selectors, revocation/expiry UI paths, reviewed owner reauthorization, authorization holds, receipt settlement and owner-preserving scheduler checks are retained or fail closed when their required SQL functions are absent. Employee sending and delegated campaign execution remain disabled.

- Corrected the resource-scope proposal’s invalid assignment cleanup, added expiry-aware scope/assignment records, and improved proposal scheduler fairness across owners. API authority administration now probes its installed RPC before mutation; owner reauthorization requires a fresh session and the installed reauthorization function.
- SQL dependencies remain unapplied campaign authority/resource-scope/review-gate/receipt proposals in their declared order. No provider, worker, database or runtime validation was performed.
- Source reconciliation adds a fail-closed delegated invitation record path: the target is created inactive with an unusable generated password and `must_change_password=true`; no credential, invitation token or provider delivery is exposed. Completion remains blocked until an owner-approved invitation completion channel exists. Existing verified-contact password recovery remains distinct from forced password rotation and is not weakened.
- Proposal corrections: email workspace `selected` is created before functions reference it, and campaign workspace admission no longer recursively requires owner self-authorization for a delegated partition. Intended proposal order is the reported 143-version baseline, `L13D-2B-1-mail.sql`, `L13D-2B-1-whatsapp.sql`, `L13D-2B-1-whatsapp-guards.sql`, then `L13D-2B-2-campaigns.sql`; `L13D-2C-business-roles.sql` is applied after the baseline staff-role tables and before any activation of delegated administration. Superseded/parallel assignment proposals remain excluded.

## L13D.2C.5A — Campaign administration contract · 26 December 2026

`docs/migration-proposals/L13D-2B-2-campaigns.sql` now contains the owner-only `wc_admin(text,jsonb)` contract for searchable employee/resource inspection, workspace grant/revocation, caller-supplied expiry validation and reviewed reauthorization. The API probes this RPC and fails closed when unavailable. Employee execution and sending remain disabled.

## L13D.2C — Business role delegation · 26 December 2026

**Open, source only. Not installed, runtime verified or accepted.** `L13D-2C-business-roles.sql` now proposes approval, archive and version state for subordinate roles, with no seeded approvals or assignments. The existing Administration register remains the authoritative UI; the new narrower business-admin API path is not treated as released until its integration is reconciled with the baseline staff lifecycle handlers.

- Preserved owner-only identity and security controls, QA boundaries, deferred staff authorization systems and all release flags. Invitations must be inactive and must not disclose credentials; no invitation delivery is implemented by this phase.
- Remaining reconciliation: compare role/user triggers and columns with the installed baseline, remove or separately integrate any unmounted experimental UI, validate role approval invalidation, session revocation, mailbox read/send separation, WhatsApp assignment confirmation and campaign lock ordering.
- Source reconciliation in this phase adds functional Assigned-only/Full-workspace selectors for the existing Leads and synthetic Cases grants, corrects business-admin permission ceilings and role-scope initialization, integrates the authoritative Roles & Permissions editor with `businessAdmin()` for inspected, version-checked role create/edit/duplicate/approve/archive/restore/remove operations, and integrates the existing staff register with the same server-reviewed path for delegated activation, suspension, deactivation, primary-role assignment, password-change initiation and session revocation. Employee creation remains on the existing owner credential workflow; delegated invitation completion remains fail-closed because no supported completion channel is configured. Organization administration remains in the existing Organization workspace and uses the installed scoped operations path when available, with the owner fallback preserved. The legacy `save` role path now delegates to the same business-admin authorization instead of retaining a separate owner-only write path. Email, WhatsApp, campaign and document controls remain outside this task.
- No build, typecheck, test, database execution, provider operation or deployment was performed. L13D.2D remains reserved for owner validation and consolidated release.

## L13D.2B.2 — WhatsApp campaign operational delegation · 26 December 2026

**Open, source only. Not installed, runtime verified or accepted.** Supersedes earlier campaign release notes for this proposed path only. No changes to the 17 deferred migrations, legacy `campaign_ops.*` release exclusion, Zoho, or other workspaces. No credentials or permissions seeded.

- Existing Roles & Permissions vocabulary: `whatsapp-campaigns.` + `view`, `create`, `edit`, `rename`, `delete`, `duplicate`, `audience`, `recipients`, `sources`, `group_create`, `group_edit`, `group_duplicate`, `group_archive`, `group_restore`, `template`, `map`, `override`, `timing`, `assign`, `reassign`, `unassign`, `review`, `approve`, `launch`, `schedule`, `pause`, `resume`, `cancel`, `reports`, `analytics`, `delivery`, `export`, `preferences`, `granted`, `withdrawn`, `declined`, `blocked`, `released`, `enable`, `disable`, `controls`, `configure`, `emergency`, `release`. View/page scope remains mandatory. Review precedes approval or either launch type; approval is not delivery. Export requires delivery. No forced separation of people when the same employee is explicitly granted multiple duties. Campaign control changes affect all jobs; delegated configuration must retain both quotas. Global WhatsApp releases, prices and budgets are not campaign privileges.
- Existing campaign POST, register, editor, group snapshots, preferences, review ticket, lifecycle, report and CSV paths are reused. `whatsapp-campaign-access.ts` applies effective permission and draft-change checks; `wc_open` binds transaction, real session, action and partition. `wc_share` checks the current revision, eligible workspace and prior assignment generation. No self-assignment or resource grants via sharing. Creation gives the creator access only to the new campaign or group. `owner_id` remains the composite-key partition; actor evidence lives in `wc_origin`, `wc_approval`, `wc_execution`, the dispatch creator and audit. Pre-proposal owner-only records are backfilled from the baseline partition, not new employee evidence.
- Proposed installation order, subject to separate approval: reported 143-version baseline ending `20261224130000`; L13D.2B.1 WhatsApp then WhatsApp guards (including `wa_daily_staff`, `wa_daily_cost` and the daily budget guard); then **one** `docs/migration-proposals/L13D-2B-2-campaigns.sql` transaction. No dependency on mail, the earlier assigned-run proposal or deferred organization, planning, review, worker or runtime migrations. Do not combine the two assignment models. The legacy assigned-run API declines requests once the new proposal is present. Review any old assignments explicitly; no automatic conversion.
- **Non-additive; explicit review required.** Changes `wa_campaign_next_owner()` and `wa_campaign_reserve(uuid,uuid,uuid,text,text,text)` from `20261221120000`, retaining the `20261221150000` quota edits, and `wa_campaign_configure(integer,text,boolean,boolean,boolean,integer,integer,boolean,boolean)` from `20261221150000` via guarded definition edits. Replaces `whatsapp_live_budget_guard()` on the existing dispatch trigger after L13D.2B.1. No replacement of `whatsapp_live_owner`, `wa_campaign_control_change`, `wa_campaign_revision`, `wa_campaign_run_guard`, `wa_campaign_receipt`, `wa_lifecycle_guard`, `whatsapp_live_dispatch_policy_guard`, `wa_template_authorization_guard`, callback verification or the single-delivery index. Retain `campaign_revision`, `group_revision`, `wa_freeze`, `wa_run_guard`, `wa_dispatch_guard`, `wa_template_guard` and receipt triggers. Verify exact deployed definitions, trigger order, security-definer ownership and permissions before approval.
- New `wc_creator`, `wc_group`, `wc_review`, `wc_launch` triggers record creation, approval, launch and resume. `wc_scope_revoked`, `wc_workspace_revoked`, `wc_user_revoked`, `wc_role_revoked`, `wc_term_revoked` check affected delegated participants; a hold pauses remaining work without clearing a reserved request. Changes to users, roles and terms can therefore contend with the campaign lock. New `wc_read`, `wc_insert`, `wc_update`, `wc_delete`, `wc_event`, `wc_grant`, `wc_preference` policies supplement (do not replace) owner and restrictive lifecycle policies. Affected tables: `whatsapp_campaigns`, `whatsapp_campaign_sources`, `whatsapp_campaign_recipients`, `whatsapp_campaign_events`, `whatsapp_audience_groups`, `whatsapp_audience_group_members`; `wa_campaign_{values,reviews,review_rows,runs,jobs,history,exports,controls,grants}`, `wa_preference_events`; `whatsapp_live_{release_control,callback_control,inbox_control,configuration_events,recipients,customer_profiles,conversations,recipient_consent_events,dispatch,templates,template_versions,template_sync_events}`. Global accounting uses `wc_totals`; no general budget-table grant. New private tables have RLS and no direct runtime grants.
- Separately provision expiring `wc_workspace` and `wc_scope` recipient, group, template and campaign access. One owner partition per employee. No org hierarchy assumed. Scheduler-only `WELMITY_CAMPAIGN_SCHEDULER_SECRET` is a random 64-character lowercase hexadecimal secret; `wc_scheduler.verifier` is SHA-256 of the UTF-8 text, not decoded bytes. Never expose the secret to browsers, application requests or logs. `WELMITY_WHATSAPP_STAFF_SEND_ENABLED` and `WELMITY_WHATSAPP_STAFF_CAMPAIGNS_ENABLED` must both be true in addition to normal infrastructure and campaign controls. No changes to the baseline database profile; this is a scheduler proof, not isolation by a separate database login.
- One existing scheduled tick, no public execution endpoint. Mixed runs use the delegated branch; owner selection and row claim both exclude them. `wc_valid` checks initiating create/duplicate authority, approval, launch/schedule, current resumer, role/page, workspace, and all material scopes at admission, claim, binding, reservation and locked handoff. `wc_bind` uses a worker context without a human actor setting. Recheck provider binding, reviewed identity, consent, suppression, personalization, controls, quotas, budget and correlation before handoff. A revoked participant cannot be silently replaced by a collaborator. Restore required authority and explicitly resume a held run or cancel and review a new draft. A provider submission already started cannot be recalled. `wc_finish` settles by proof, lease and request even after revocation; verified callback evidence wins. Expired delegated reservations become uncertain, never automatically replayed; recovery requires a running scheduler with valid proof.
- Before release drain both API and scheduler, review SQL drift and lock behavior, validate negative access, group completeness, assignment expiry, mixed and owner-only runs, approval freshness, aggregate visibility, callback races, uncertain recovery, quota boundaries and performance at 5,000 recipients. No automated or database validation performed. Rollback requires coordinated containment, preserving assignments, actor and receipt history and isolating delegated jobs before any old worker or selector is restored. Never roll back only the worker or automatically requeue held or uncertain jobs.

Delegated runs require the approved pricing month, revision and unit price and the same current enabled template grant. Month rollover, repricing or replacement of the approved grant invalidates that evidence; cancel pending work and approve a new draft instead of resuming against changed evidence. Settlement does not require those permissions or prices to remain current.

## L13D.2B.1 — Daily communication operations · 26 December 2026

**Open — partial source implementation only. Not production-ready.** Supersedes the daily-operation notes below. No changes to campaign functionality, current assignments, credentials, active migrations, or the 17 deferred proposals. No execution, tests, provider requests or deployment.

- Roles & Permissions uses the communication catalog, page allowlists and current grants. Employee APIs: `welmity-admin` for Email and `welmity-whatsapp-assigned` for released WhatsApp operations. No owner impersonation. `email-accounts.assignments` permits inspection, `.assign` permits matching primary changes and `.assign_shared` additionally permits approved shared pairs. Assignments do not supply mail action permissions. No self changes or delegated changes to owners, QA accounts, mailbox writers or user/role writers.
- Email → Email accounts: one active primary or preapproved shared corporate account per employee, independent read/send checkboxes, recent session for changes, optimistic revision and audit. Shared accounts are existing independently credentialed primary addresses, never another EMS login or provider alias. Shared approvals constrain both assignment and use; drafts and mailbox metadata are shared at mailbox scope. Saved records including revocations override the two legacy Email JSON maps. Remove legacy entries under owner change control before any rollback that would remove the assignment function. Provider credentials remain server-only. EMS draft folders, search, seven-day-or-shorter archive/trash, restore, label/signature updates and personal 30-day submission counts. Existing inbox/sent, reply, shared templates and send retained. Forward text checks source and sender; ordinary attachment list/download and validated local outgoing attachments use separate actions and existing provider switches. No inherited Drive permission. Rechecks before requests do not recall in-flight mail or erase downloaded data.
- WhatsApp: separate assigned and all eligible scopes (100 latest threads/messages), released role plans, transfers, retained attachment list/download, masked recipient enrollment and evidence-based withdrawal, enabled Utility text template review/disable, aggregate 31-day reports, cap reductions, tighter daily limits and outbound emergency stop. Recent authentication for sensitive controls. Staff text replies and Utility initiation on eligible existing threads require explicit grants, existing staff read release, corresponding role send plan, provider switches, **WELMITY_WHATSAPP_STAFF_SEND_ENABLED=true** (default off), current priced budget and both daily limits enforced. Review ticket, consent, eligibility and shared reservation checks repeated before locked provider handoff. Revocation blocks later checks, not already submitted messages. Reconcile reserved/uncertain records; never auto-retry.
- Unapplied proposals under `docs/migration-proposals/`: `L13D-2B-1-mail.sql` (assignment table/RPC and draft trash marker); `L13D-2B-1-whatsapp.sql` (session-bound projections and operations); then `L13D-2B-1-whatsapp-guards.sql` (staff reservation and settlement, assignment and budget trigger extensions). Last proposal is **not purely additive**: two existing owner-only trigger functions need separate review and explicit authorization before any installation. No table RLS broadened. Review against actual installed definitions and validate owner compatibility, negative authorization, concurrency, callbacks, stale UI and rollback before release.
- WhatsApp additions: encrypted business profile read/edit; archive/restore without consent changes; evidenced initial grant/refusal, withdrawal and later-date reinstatement; new unassigned thread for consented recipients with all-thread and template initiation authority. No message is sent by starting a thread. Local media uses the free-form service window, storage and provider gates, bounded bytes, encrypted storage, lease, review and shared dispatch ledger. No file captions or Drive browsing. Own fixed Utility text drafts and submission reuse the provider write workflow; enabling fresh approved fixed text or previously mapped revisions requires provider verification. No authentication templates, marketing, provider approval override, sync, variable configuration or uncertain draft recovery delegated. Outbound resume is global, requires enforced budget, limits and active controls; no master switch, price editing or limit bypass. Standalone assigned read remains a separate entitlement.
- Zoho adapter boundary: actual provider Inbox/Sent, read filters, pagination, message retrieval, ordinary attachment list/download, new sends, replies and local new-message attachments. Search filters loaded rows only. No existing provider search, custom folder operations, archive/trash/restore or draft synchronization in this adapter. Reply attachments explicitly rejected. No claims about current upstream availability or OAuth scopes; no new provider endpoints, provisioning, native shared-folder APIs, alias access or Drive transfers. EMS preparation folders do not mutate Zoho.
- Email source reconciliation status: delegated Email navigation now exposes only pages that pass the existing communication page/action grants. Non-owner live status, read, send, reply, forward-text, attachment list/download and assigned-mailbox label/signature paths are dispatched through `employeeMail()`, which re-resolves the authenticated actor, assigned read/send mailbox, assignment revision, shared-mailbox boundary, provider credential and release gate on each request. Owner-only preparation records, mailbox registration, provider connection status/test, composer library, purge, outgoing Drive attachments and unsupported settings remain owner-only. The existing `email-desk` assignments/choices/assign branches provide searchable assignment UI and revision-checked requests, but the assignment RPC/tables in `docs/migration-proposals/L13D-2B-1-mail.sql` remain unapplied; legacy JSON assignment maps remain the fail-closed compatibility fallback. Source-complete for the implemented paths; database-install compatibility, live provider behavior and integrated acceptance remain blocked/not performed.

### L13D.2B.1 installation review — proposals only, not execution instructions

Target owner-reported 143 migrations ending `20261224130000`, schema `welmity_admin`. Compare deployed definitions, grants, locks, function owners and trigger order before approval. Do not include later deferred migrations or the L13D.2B campaign proposal. Review the following three transactions as one release, in order, with staff sends off; do not release partial installs:

1. `docs/migration-proposals/L13D-2B-1-mail.sql`: draft trash flag and column update privilege, saved access, `email_shared_scope` and session-bound `email_assignment`. No seeded pairs. Shared approvals require separately authorized administration outside the runtime. Revoke saved access before retiring a pair to prevent reactivation on future reapproval.
2. `docs/migration-proposals/L13D-2B-1-whatsapp.sql`: `wa_daily_staff`, `wa_daily`, `wa_staff_draft`, and empty `wa_budget_approval`. Only a separately approved month, exact base budget revision and ceiling in 1/10000 INR units permit an increase; a revision change invalidates approval. No runtime approval writes. Existing template transition/audit, authorization and contact activity triggers remain in place.
3. `docs/migration-proposals/L13D-2B-1-whatsapp-guards.sql`: requires step 2. Adds `wa_staff_submission`, `wa_daily_cost`, `wa_staff_start`, `wa_daily_message` including media stages. **Non-additive; separate authorization required.** Replaces bodies of `whatsapp_live_assignment_guard()` (baseline `20261219105849`, eligible non-owner transfers) and `whatsapp_live_budget_guard()` (`20261219103829`, separate priced staff check, original owner budget check retained). No trigger rewiring or replacement of the owner predicate, media pull, dispatch policy or campaign functions. Before rollback disable staff operations, reconcile in-flight reservations, callbacks, draft states and orphan uploads, restore exact reviewed baseline guard bodies before removing their dependencies, and preserve assignment denials and audit history. No automatic down migration.

Step 3 also adds `staff_staged` (false for existing uploads) and replaces **two owner-only maintenance functions** from `20261220140000`: `whatsapp_outbound_cleanup_claim(uuid,boolean)` and `whatsapp_outbound_cleanup_finish(uuid,uuid,text)`. Owner maintenance can process abandoned staff uploads without changing uploader identity. Existing lease, grace, dispatch/attachment exclusion and storage gates remain. No staff cleanup or scheduled cleanup. Include both bodies in separate change review and restore them before dropping the flag. Four baseline function bodies in total change in step 3, two of which are trigger functions.

## L13D.2B — WhatsApp and Email delegation · 26 December 2026

**Partial source implementation, not accepted or deployed.** Preserve the reported 143-version baseline, all 17 deferred proposals, existing assignments and L13D.2A. No grants seeded. New actions and explicit page options are in the shared role editor.

- Email: inbox and sent reads, new sends, replies and active shared template operations. Separate server-side `WELMITY_EMAIL_READ_MAILBOXES_JSON` and `WELMITY_EMAIL_SEND_MAILBOXES_JSON` maps use employee UUID → unique mailbox UUID. Missing or malformed assignments deny access. Active address must match the staff email and provider configuration. Replies require both assignments. No inherited Drive authority or mailbox administration. Existing preparation-save grants remain independent.
- WhatsApp: primary workspace reuses the released assigned inbox. Existing standalone read rights still require domain release and assignment. Assigned campaign monitoring, aggregate reports, pause and cancellation require `docs/migration-proposals/L13D-2B-communication-operations.sql` (unapplied, outside the active chain) and explicit unexpired run assignments. No assignment writer included. No owner impersonation or changes to scheduler, callback or reservation paths.
- **Release blockers:** employee creation, approval, launch, resume, claim and dispatch are not implemented. Baseline campaign RLS, template grants, reservation procedure and job selection require owner authority. Before employee execution, bind creator, approver and launcher to the reviewed revision and scope; recheck them at claim, reservation and locked handoff, hold on revocation and reconcile uncertain receipts without replay. Full live WhatsApp actions, mailbox-scoped preparation registers, attachments and administration remain incomplete. No runtime checks performed. No subsequent module authorized.

## L13D.2A — Password policy and visibility · 26 December 2026

Owner-reported accepted production baseline: `43ae7b4a`, 143 installed Supabase migrations. L13D.2A is application source only, pending owner checks and manual acceptance. All 17 proposals stay deferred. No operational delegation or further module work in this step.

New account passwords require 8 or more characters with uppercase, lowercase, a number and punctuation or a symbol, within 256 UTF-8 bytes. Preserve existing hashes and sign-in verification; no retrospective resets. Keep blank replacement fields unchanged. Retain cryptographically random 24-character staff passwords. Password fields start masked, with independent keyboard-accessible visibility controls. OTPs, recovery codes and file encryption are separate from the account policy.

Owner acceptance: verify legacy sign-in, new-password limits and confirmation, blank edits, generation, independent visibility, MFA and recovery, session revocation and rejection of invalid direct writes. No migration selected.

### Earlier release checkpoints

**Controlling release decision:** `L13D-INITIAL-RELEASE.md` supersedes the enterprise completion and proposal-installation sequence below. Accept only the practical baseline release; no pending SQL is selected. After explicit acceptance: M03 Hospital & Doctor Management, Hospital Onboarding and Hospital Portal → M06 Referral Partner Management and Portal → M07 Patient Management and Portal. M03 has not started.

**26 December 2026 checkpoint:** Proposal 17 follows the 143 installed (owner-reported), 16 pending baseline. The local process-routing and restricted read changes are incomplete; no migration ran or credential was provisioned. Follow the proposal 17 hold points in the L13D completion register. Do not deploy, activate scoped policy, enable employee dispatch, or begin M03.

**Proposal 16 checkpoint:** 143 installed per owner; 16 pending, 159 local migration files. `20261225050000_welmity_org_placement_review.sql` depends on `20261225040000`. Restricted placement preflight and a policy-configuration guard are source proposals only. The shared database credential is a known source blocker, not a pending validation result. Keep gates closed and do not advance to M03. Consolidated acceptance is in the completion register.

**Latest source checkpoint:** 143 installed (owner baseline), 15 proposed; `20261225040000_welmity_employee_mutation_boundary.sql` depends on proposal 14. Scoped staff writes, role population checks, native SQL boundaries and lead exports are detailed in the API coverage and completion register. Scope-placement writes and runtime privilege assurance remain blockers. No activation or M03 start; the older checkpoints below are historical.

Proposal 14 continuation retains the same migration inventory. Restricted profile reopen, rename/review write-time checks and duty revision handoff are integrated in local source. The remaining Administration operation and export parity is unfinished development, not deferred module work. Sequence unchanged: finish L13D, owner acceptance, then M03 → M06 → M07.

**Current local checkpoint:** 143 installed (owner-reported), 14 unapplied proposals; latest `20261225030000_welmity_employee_projection.sql`. Employee projection and restricted-writer coverage are recorded in the completion register and API ledger. No policy assignments, activation, acceptance or M03 start. Independent SQL/alternate-reader and timed-mutation parity remain release blockers.

1. Finish L13D, Advanced Enterprise RBAC. Development acceptance requires consistent Administration enforcement and no known material bypass in the accepted scope. Owner validation and approval are separate from source completion.
2. Pause remaining M01 Administration development. L13E–L13P are **deferred, not cancelled**.
3. After explicit owner acceptance of L13D, prioritize M03: Hospital & Doctor Management, Hospital Onboarding and Hospital Portal. Hospital onboarding is commercially urgent; that urgency does not waive the acceptance gate.
4. M06: Referral Partner Onboarding and Partner Portal.
5. M07: Patient Onboarding, Patient Management and Patient Portal.

The sequence after M07 requires owner approval. Earlier schedules and “next” items below are historical where they conflict with V4.0. Existing operational models stay in place. Employee campaign dispatch is deferred to its operational phase and stays disabled. No onboarding starts in L13D.

## Consolidated L13D continuation — 24 December 2026

**Batch 1 source checkpoint:** proposal `20261225020000_welmity_admin_review.sql` supersedes the coarse staff review fence without locking all sessions. Administration role review, named staff nomination checks and governance page/projection changes are partial. No activation or release; review the outstanding record/field, delegation and independent-handler work in `docs/L13D-COMPLETION-REGISTER.md` before accepting Batch 1. The owner's previous validation predates these edits.

**Latest source checkpoint:** reported 143 installed; eleven earlier proposals preserved, plus unapplied `20261225010000_welmity_staff_review_boundary.sql`. Independent activation for ordinary delegated role review, a conservative population fence, and non-cascading compatible nomination changes are proposed. Employee dispatch is separately locked off; a worker with independent claim/budget/handoff authority does not exist. Do not activate, deploy or start L13F. Exact continuation and unexecuted acceptance cases are in `docs/L13D-COMPLETION-REGISTER.md`. The existing workspace ledger remains partial, not a production coverage declaration.

The next source-only batch adds persistent row scopes and detail field restrictions at the media/SEO database boundary. Proposal `20261225000000_welmity_register_policies.sql` follows the ten preserved proposals. No records, roles, policies or dispatch settings seeded. All other resources still need their own enforcement integration; see the completion register for current limits. No acceptance or release.

Resume from `docs/L13D-COMPLETION-REGISTER.md`. Local source adds two layered summary operations, a named owner staff-duty ceiling editor, scheduled-aware early revocation, primary-assignment stale detection and explicit legacy campaign-worker partition checks. New proposal `20261224230000_welmity_summary_layers.sql` follows the nine preserved proposals; none executed. This does not unify all staff handlers, deliver enterprise record/field policy, or complete independent employee dispatch. No owner acceptance, production release or L13F. Earlier entries below are historical.

## L13D.4 — bounded delegated administration (24 December 2026; local source only)

New employee-specific duties intersect the existing expiring target-role nomination with operations, seven eligible layered permissions and maximum duration. No automatic grants. User and Role registers expose eligible delegated actions. Rotation ends sessions and requires the employee's own password change; it is not forgotten-password recovery. Delegate-created roles remain unassigned, do not inherit ceilings, and can be edited, archived or restored only within their originating nomination while unassigned. See API coverage for compatibility boundaries.

New **unapplied** `20261224220000_welmity_staff_duties.sql` follows `20261224210000`. No certification of uniform ceilings across prior staff handlers or independently scoped services. No compilation, validation, tests or release. Employee dispatch disabled. No L13D.5 or L13F.

## L13D.3 — employee access layers (local proposal, 24 December 2026)

Primary role and authentication remain unchanged. The existing employee profile Permissions tab adds an owner-only editor for dated additional roles and individual grants/denials on seven gateway operations. Empty storage by default. Newly assigned roles cannot confer access administration, MFA/session policy, campaign dispatch or protected owner authority. Owner changes require a recent session, reviewed snapshot and reason. Revocation takes effect on subsequent authorized gateway requests; it does not recall data already returned. See the API coverage handoff for scope and compatibility limits.

New **unapplied** proposal `20261224210000_welmity_staff_access_layers.sql` follows `20261224200000`; all seven earlier proposals preserved. No validation, compilation, runtime testing or schema execution in this continuation. Employee dispatch disabled; no L13D.4 or L13F.

## L13D.2 — reusable authorization engine (development source only, 24 December 2026)

Implemented request-local permission decisions, registered resource/operation matching, record scopes, scalar field projection, all-or-nothing writable-field selection and conservative delegation envelopes. Existing operation-contract callers now use the flattened-session compatibility decision. Full policy evaluation is an opt-in server integration, not blanket workspace enforcement. No role edits, new grants, migration, dispatch release, deployment, validation or testing. See the integration contract at the top of `L13-API-COVERAGE.md`. No next milestone started.

## L13D continuation — partial local implementation, 24 December 2026

Not ready for release. A shared operation contract now drives selected checks in the admin gateway and Security Centre and groups the corresponding permissions in the existing role editor. One new unassigned permission exposes only active standalone business names and organizations. It is an alternative to full directory access, not a denial of another grant. Role edits compare the reviewed name, permission set and assigned count under lock. A changed count blocks save; equal counts do not prove an identical employee roster. Release the editor and gateway together.

The owner campaign register no longer requires the pending authority table simply to list campaigns. If installed, the table is still consulted for hold display; permission or SQL errors are not translated to a successful list. Actual HTTP 503 resolution is not confirmed. The receipt worker is not a dispatch authority. Employee dispatch remains disabled. No new migration, worker change, validation or testing in this continuation. The earlier L13E typecheck is not evidence for these edits.

Outstanding: cross-workspace record/field policy storage and enforcement, per-handler permission inventory, complete delegation and employee dispatch; see `L13-API-COVERAGE.md`. Preserve the 143-version baseline and seven ordered proposals, do not start L13F, and do not release this checkpoint as enterprise RBAC.

## L13E — Security Centre governance (local source, 24 December 2026)

Status: **not production-accepted**. The existing Security Centre overview hosts internal tabs for aggregate evidence, access inspection, privileged/expiring access, monitoring and owner role policies. No workspace, sidebar entry or My Account operation was added. The `security-governance` API action requires a current non-QA actor without a pending password change and development/localhost configuration. The three new `security_governance` capabilities (`overview`, `review`, `monitor`) are described in the assignable role catalog, not granted to any role. Review can record a snapshot, not edit the inspected grants. Existing staff delegation ceilings remain in force; this path does not extend them.

- Organization totals come from existing session, recognized-device, factor, verification, user, grant-term and audit records. Dormant means a known last login older than 90 days. Never-observed login is separate. The privileged register uses root status and selected staff administration grants; it is not a classification of every sensitive business permission. Signal counts are recorded events, not confirmed intrusions or unresolved incident counts. Database/service failure is unavailable, not zero.
- Snapshot review repeats the effective-grant calculation and rejects a changed snapshot. Role grants and individual dated terms are shown; resource-specific or page-specific decisions cannot be inferred from that snapshot alone. Reviews and governance denials are audited. Monitoring is bounded to selected recorded event types (latest 100, 30 days); it is not comprehensive escalation detection. Failed password events do not store the attempted identifier.
- Root-owner responses: re-enter current owner password for single/all session revocation, forgetting a device and its linked sessions, emergency suspension or changing a role policy. Five failed step-ups within 15 minutes block further attempts temporarily. Self, owner and QA targets are excluded from administrative response; personal controls are unchanged. No raw session token or stored token hash is sent to the UI.
- New **unapplied** `20261224200000_welmity_governance_session_policy.sql` follows the six untouched proposals through `20261224190000`. Empty policy table by default. Role changes end existing sessions. Session triggers constrain ordinary staff by absolute expiry and one same-day UTC interval; optional MFA requires recorded second-stage metadata in the session-issuance transaction. Missing evidence fails closed. Owner and QA roles are not intended trial targets. Activity refresh is wired to the authenticated development admin gateway, not every independent route. Background gateway requests count as activity; this is not proof of user interaction. Other session caps still apply.
- Optional sensitive-transfer denial covers delegated document download, incoming attachment download, version download, and delegated campaign outcome export in the admin gateway. It is **not** a global DLP or export policy. Configurable IP restrictions are **not implemented**: no verified ingress client-address contract was established. Do not use arbitrary forwarding headers or a database pooler's address as the client IP.
- The existing **local Campaigns HTTP 503 is pending owner verification**; it was not reproduced or resolved here. Employee campaign dispatch remains disabled. No L13F work.

**Owner manual acceptance** (isolated development environment, only after separately authorized schema preparation):

1. Verify the exact target/version chain separately. Retain an independent root-owner session. First check existing personal Security Centre and Administration paths with no new grants or policies.
2. Compare each organization KPI against controlled fixtures. Distinguish an empty result from unavailable evidence, expired terms from current terms, no login from dormancy, and unrecognized browsers from confirmed incidents.
3. With three separate delegate roles, exercise only the corresponding tab/API action; verify other actions are denied, QA and password-change identities are blocked, and permission removal takes effect. Confirm expiring grants and deny-over-role examples, then change a term between inspection and review: old snapshot must not be accepted.
4. Use disposable non-owner employee sessions/devices. Verify wrong password, throttling, selected versus bulk revocation, device-linked session removal, suspension, and protected-target rejection. Check audit attribution and that no password or token appears in the UI or audit feed.
5. On a disposable role verify policy revision conflicts, UTC boundaries, inactivity and absolute expiry, all allowed login methods with and without recorded MFA, and invalidation of existing sessions. Confirm ordinary traffic cannot extend the absolute deadline. Try the covered transfer operations before and after blocking them. Verify an independent owner can still sign in and remove the policy. Do not infer coverage for other endpoints.

Evidence to date: local source inspection and `tsc --noEmit --incremental false --pretty false` (exit 0). No DB queries, migration execution, provider calls, runtime tests, deployment or production changes. Owner manual acceptance remains outstanding.

## Campaign execution handoff — development proposal 20261224190000

Receipt settlement and expired reservation recovery now have a worker-only path. It uses the existing dispatch ledger and receipt trigger and never retries an ambiguous submission. No delegated sending path is ready: claim, assessment, reservation and the final handoff still depend on owner context. Changing only the reservation body is insufficient: the live budget insert trigger calls an owner-only check as well. Do not turn a planning confirmation into a send credential.

Future coordinated release: stop campaign mutations and new claims; preserve callbacks and reconcile outstanding requests; review the complete migration chain including all five predecessors and the worker role ACLs; install the database boundary first, provision the worker identity only for the scheduler, then roll out the compatible worker and finally the API/UI. Keep delegated dispatch off through separate acceptance. Roll back by stopping new dispatch, not by deleting reservations or clearing holds. Source edits only; no migration or release authorized.

# WELMITY — Living Master Development Plan
Version: 3.0 | December 2026
Owner: Varada Nexus Private Limited
Status: Working roadmap; scope may evolve with owner approval.

**Organization delegation candidate (not installed).** The new 20261224140000 migration and application code prepare individually configurable section reads and transactional organization writes without authority to grant permissions onward. See the current organization delegation entry in L13-API-COVERAGE.md for scope, release order and owner acceptance. This does not complete delegation across other workspaces.

**December 24, 2026 — L13 refinement checkpoint (local, not released).** Administration has one Organization Structure sidebar entry and ten internal sections. Named links remain available, including secondary register links. The six-tab role editor searches grant descriptions. No new operational permissions, delegated organization execution, or role-administration ceilings are enabled. The local API coverage handoff distinguishes catalog counts from enforcement and describes the cross-register read dependencies. Release order remains: finish operation-by-operation review; prepare and review additive session-bound SQL and ceiling checks; owner installs the reviewed migration; verify revocation and transactional safeguards; only then expose new grants and perform owner acceptance. Do not install or deploy this checkpoint as a delegation release.

## Baseline
L14 public website closed and live, per 23 December handover. Published code: 01e745d020432346e4719428e7fc2fedb7aface5. Reported migrations: 140/140. Existing EMS, authentication, RBAC, AMITY AI, CRM, Contact Directory, document management, email and WhatsApp foundations must be preserved. These are handover-reported statuses, not a fresh audit. L13 not started; proposed next scope is Advanced Administration.

## Master sequence
The first ten phases follow the owner's requested order. Remaining phases are proposed. Estimates are preliminary working days, not deadlines. Master phase numbers are distinct from historical L-series identifiers.

| Phase | Module | Status | Days |
|---|---|---|---|
| M01 | Advanced Administration Workspace | See L13D gate; L13E–L13P paused | 4–6 |
| M02 | Public Website Optimization & SEO | Closed · Owner accepted | 3–5 |
| M03 | Healthcare network and both Connect portals | M03.3–M03.5 consolidated · manual acceptance pending | M03.6 held |
| M04 | Procedures, Packages & Pricing | Planned | 4–6 |
| M05 | Travel & Concierge | Planned | 3–5 |
| M06 | Referral Partner Management + Portal | Planned | 4–6 |
| M07 | Patient Operations + Patient Portal | Planned | 6–10 |
| M08 | Continuity of Care & Follow-up | Planned | 3–5 |
| M09 | Finance & Accounting | Planned | 6–10 |
| M10 | Legal & Compliance | Planned | 3–5 |
| M11 | Human Resources & Workforce | Planned | 3–5 |
| M12 | Customer Support & Quality | Planned | 2–4 |
| M13 | Marketing & Business Development | Planned | 3–5 |
| M14 | Advanced AMITY AI | Planned | 3–5 |
| M15 | Enterprise Analytics & BI | Planned | 3–5 |
| M16 | Enterprise Automation & Integration | Planned | 3–5 |
| M17 | Final Production Readiness | Planned | 3–5 |

Total indicative effort: 61–100 working days. Re-estimate as scope evolves.

## Scope register
### M01 — Advanced Administration
Executive overview, organization/branches/departments/designations, users, granular roles and permissions, approvals, security, master data, workflows, tasks, notifications, portal administration, integrations, configuration, audit, governance, infrastructure monitoring, budgets, system health, SOPs and authorized import/export. Audit existing features before extending.

### M02 — Website & SEO

**Closed at M02.15.** See the release record for the final scope and [automatic catalogue integration requirements](../SEO.md) for successor modules. The following M02 sequence is historical.

**M02.14E.2 · Owner-authorized English informational release.** Supersedes mandatory clinical review for general English guides. Owner may release one or many saved guides without assignments, documents, expiry or endorsement. Retain optional reviewed publication, staff permissions, history, withdrawal and source invalidation. Target: 15 fixed + 97 specialities (including two fixed safety notices) + 12 treatments + 6 knowledge pages. No locale expansion or M03 work. Owner manual acceptance pending.
**Owner-directed revision · 28 December 2026.** Email Campaigns and M02.1 assessment accepted. M02.8 accepted and corporate indexing active (15 URLs). Owner confirms Google and Bing connections, sitemap submissions and homepage indexing requests. Complete all deferred M02 phases before starting M03. M02.9 is local development only; IndexNow remains disabled. Preserve the premium identity, accepted EMS and worldwide enquiries for care in India.

1. M02.1 — Assessment and defect register (accepted).
2. M02.2 — Technical SEO, controlled indexing, canonical URLs, redirects, sitemap and private-route exclusions.
3. M02.3 — Automatic dynamic SEO engine. Follow `SEO.md` for all public modules.
4. M02.4 — Competitor, keyword and legitimate free backlink research.
5. M02.5 — Global content and medical credibility.
6. M02.6 — International SEO, AI discovery and performance.
7. M02.7 — Search Console, Bing and indexing activation preparation only.
8. M02.8 — Consolidated production release and manual Owner acceptance.

9. M02.9 — Automatic IndexNow publication delivery and recovery. Separate database, release and activation approval required. M02.9A prepared locally; migration 171 pending.
10. M02.10 — Clinical Editorial in Website Management. Local source and migration 172 prepared; see search release guide §4. Reconcile the 115-resource baseline before release. No inherited medical approvals or automatic indexing expansion. Owner acceptance and genuine revision-specific evidence outstanding.
11. M02.11 — Website Management → Translations. Local register, migration 173, nine disabled languages and 135 condensed page drafts. Full English content and tool parity, language and clinical approvals, runtime and release acceptance pending (§5). No new search wave. Stop before M02.12.
    M02.11A — Partial only. Shared SiteShell wired into locale route and Desk preview; nine shell dictionaries, CMS-aware fields, destination directory, callback language and phone improvements. Shared shell acceptance pending; fourteen page adapters outstanding. 0/135 accepted. Keep locale publication blocked. See §5 for manual acceptance.

Preserve the production indexing policy, applicable clinical evidence gates, approved L14 design, accessibility, patient rights, privacy and consent. Provider onboarding remains M03; procedures, packages and pricing remain M04.

### M03 — Hospitals & doctors

**Owner decisions, 29 December 2026.** Both portals belong to M03. Registration is free; no registration or membership payments. Hospitals register publicly (applicant only) or through EMS. Doctors register publicly, by hospital invitation or through EMS and may finish registration while awaiting affiliation. Only WELMITY creates and provisions operational hospital accounts; hospitals can request users, never grant privileges. Applicants cannot self-promote or claim existing access by matching a name.

All eligible verified providers may be listed, with partnership distinctly labeled, never required for listing. Portal edits require WELMITY publication; authorized EMS staff edit, verify and publish directly within scope. Doctors require at least one current confirmed eligible hospital affiliation for operations and listing. Require both parties or an authorized, justified, evidenced and audited EMS exception. Suspend portal access, partnership, publication or an affiliation separately; retain history and revisions.

Website profiles only, no generated PDF brochures. Support flexible commercial models, electronic execution and manually signed uploads behind approved document security. Secure messaging, Zoho email and WhatsApp reuse existing permissions. Proposed defaults: factual comparisons without invented rankings or public stars, primary and additional relationship managers, configurable renewal conditions and independently scoped doctor agreements.

| Phase | Scope and boundary |
|---|---|
| M03.1 | Architecture and initial blueprint (`a1020428`). |
| M03.2 | Network identity, private database extensions, permissions and reconciliation. Migration 183 installed. |
| M03.3 | Advanced Hospital Management workspace; scoped lists, aggregates and details. |
| M03.4 | Hospital registration and onboarding; applicant and EMS intake, verification and evidence. |
| M03.5 | Groups, branches and clinical infrastructure; demonstrate standalone and multi-site operation. |
| M03.6 | Partnerships and commercial arrangements; managers, scope and renewal. |
| M03.7 | Agreements, confidential document security and signature workflows. |
| M03.8 | Advanced Doctor Management workspace; one clinician across sites. |
| M03.9 | Doctor onboarding, registration matching, claims, affiliations and schedules. |
| M03.10 | WELMITY Partner Connect; isolated applicant and representative access. |
| M03.11 | WELMITY Doctor Connect; isolated applicant and professional access. |
| M03.12 | Portal communications and notifications; consent and recipient controls. |
| M03.13 | Public hospital and doctor directories; approved revisions, factual comparison and withdrawal. |
| M03.14 | Automatic M02 SEO and multilingual integration; eligibility, inventory, sitemap and recovery parity. |
| M03.15 | AMITY AI and enterprise integrations; authorized projections only, no M04–M10 implementation. |
| M03.16 | Consolidated production release, rollback review, Owner manual acceptance and closure. |

### M04 — Procedures, packages & pricing
Specialty/procedure/treatment masters, hospital rate cards, care packages, inclusions/exclusions, pricing and margins, currencies, estimates, quotations, revisions, discount approvals, validity, comparisons, public publishing, cost planner integration and profitability.

### M05 — Travel & concierge
Medical visa, flights, airport assistance, accommodation, transport, interpreters, companions, vendor onboarding, agreements, service rates, packages, bookings, cancellations, itineraries, secure documents, emergency escalation and vendor performance.

### M06 — Referral partners
Internal workspace: lead conversion, onboarding, territories, relationship managers, agreements, attribution, performance, approved commercial arrangements, classifications, approvals/suspension, marketing resources, training, settlement authorization and audit.
Referral portal (proposed Partner Connect): registration, verification, organization users, consented referrals, status tracking, documents, communications, manager access, agreements, resources, training, approved settlement statements and reports. Remuneration subject to applicable law and medical ethics.

### M07 — Patient operations
Internal workspace: lead conversion, unique patient identity, case ownership, medical history/records, assessment coordination, hospital matching, clinician-led care plans, quotations, appointments, travel, admission, treatment, discharge, communication, consent, caregiver access, escalation and analytics.
Patient portal (proposed My WELMITY): registration/profile, cases, journey dashboard, medical history/records, second opinions, provider recommendations, clinician-approved care plans, estimates, appointments, travel, admission, progress, discharge documents, secure messages, privacy/consent, authorized caregivers, notifications, support and AMITY AI.

### M08 — Continuity of care
Discharge instructions, clinician-defined follow-ups, prescribed medication information, remote consultations, recovery reporting, rehabilitation, consent-based local doctor handover, investigations, clinical escalation, outcomes, long-term care, feedback and case closure.

### M09 — Finance & accounting
Chart of accounts, double-entry ledger, billing, receivables/payables, hospital/vendor/partner settlements, expenses, banking and reconciliation, cash flow, GST/TDS and applicable taxes, foreign currency, budgets, maker-checker approvals, financial statements, profitability and audit.

### M10 — Legal & compliance
Contracts/MoUs, templates, legally appropriate e-signatures, consent evidence, hospital and partner due diligence, corporate obligations, privacy, cross-border transfers, compliance calendar, risk register, incidents, disputes, policies and dashboards. Security, consent and compliance safeguards apply from the start, not only this phase.

### M11 — HR
Employee directory, recruitment, onboarding, attendance, leave, payroll integration, training, performance, documents, assignments and exit management.

### M12 — Support & quality
Tickets, complaints, SLAs, escalation, satisfaction, hospital/vendor quality, incidents, corrective actions and improvement.

### M13 — Marketing & business development
Campaigns, international market research, country strategies, budgets, corporate partnerships, camps/events, social media, publishing, attribution and ROI.

### M14 — Advanced AMITY AI
Contextual assistance across EMS and three portals, multilingual support, knowledge retrieval, administrative assistance, workflow suggestions and human escalation. Voice AI optional; no unapproved spend.

### M15 — Analytics & BI
Chairman/COO dashboards, departmental KPIs, patient journey, hospital and referral performance, financial intelligence, marketing ROI, staff productivity, forecasting and authorized exports.

### M16 — Automation & integration
Cross-module workflows, notifications, tasks, approvals, scheduled reporting, document generation, escalations, unified search and operational intelligence.

### M17 — Production readiness
Security, data integrity, performance, capacity, recovery planning, SOPs, staff training, owner acceptance and controlled release.

## Architecture and competitive benchmarks
Three external portals share one authoritative patient/case infrastructure with independent role, organization, assignment and consent boundaries. No duplicate CRM or disconnected databases. Benchmark Vaidam (referrals), Bookimed (patient coordination), Lyfboat (provider collaboration), Medical Departures (onboarding), MediGence, HealthTrip, GoMedii, PlacidWay, Qunomedical and FlyMedi. Public competitor features are research references, not verified authenticated capabilities. Portal names are provisional. Consider personalized readiness checklists, patient rights, caregiver resources, continuity programmes, multilingual accessibility and verified experience content during relevant phases.

## Development and release rules
- Existing D:\welmity checkout and localhost:3000; consolidated Cline prompts when requested.
- Premium navy/teal/white UI, meaningful icons, genuine KPIs and responsive layouts.
- Preserve current functionality, unpublished work, authentication, MFA, RBAC/RLS, restricted runtime, audit, consent and retention.
- Localhost uses production Supabase; no synthetic production writes or unauthorized live communications.
- Essential build/typecheck/focused checks; owner manual acceptance. No unnecessary QA infrastructure.
- No automatic backups, migrations, commits, deployments or unapproved expenditure. Explicit release authorization required. Netlify auto-publishing remains locked.
- Documentation-only commits do not authorize application deployment.
- Never include secrets, patient records or private operational data in this public repository document.

## Progress and deviation control
This is a living plan, not a rigid specification. Before each phase, inspect current source, identify existing functionality and dependencies, and agree scope. Update this document when scope, order, estimates or status changes. Record the reason and impact; retain history rather than silently rewriting decisions. Owner approval is required for material scope changes and production releases.

Statuses: Planned, Next, In progress, Blocked, Local acceptance pending, Approved, Released, Deferred. Do not mark released based solely on build success.

### Phase tracking template
- Phase / implementation ID:
- Status:
- Approved scope:
- Completed work:
- Pending work / blockers:
- Checks actually executed:
- Owner acceptance:
- Migration / commit / deployment references (if authorized):
- Next action:

### Deviation register
| Date | Phase | Original plan | Revised plan | Reason / impact | Owner approval | Status |
|---|---|---|---|---|---|---|
| — | — | — | — | No deviations recorded after v3.0 baseline | — | — |

### Revision history
| Version | Date | Change |
|---|---|---|
| 2.0 | December 2026 | Incorporated competitor benchmarking and three connected portals |
| 3.0 | December 2026 | Owner reordered development: administration, SEO, hospitals, pricing, travel, referrals, patients, continuity, finance, legal; remaining modules sequenced afterward |

## Current next action
### L13 recovery — partial local implementation, not released

A checkpoint restoration lost uncommitted application source. Recovery commit dd0af472 preserves the three installed migrations reconstructed from production history (53 + 9 + 9 statements). Owner reports synchronization 143/143. Recovered SQL is immutable; the original and recovered staff migration byte hashes differ as expected. Do not reapply. No migration is needed for the changes below.

The dynamic workspace page now validates the session, workspace, page membership and existing capability before mounting the console. Unknown pages and duplicate page parameters are rejected; historical lead aliases redirect to the checked canonical destination. Navigation inventory: 22 workspaces, 101 named page pairs, 63 App Router page files and 34 route handlers. These are not independent authorization counts. The ten organization views reuse owner-only discovery, page, chart and overview routines, with read-only sections and cursor pagination for registers. The chart currently presents relationships in a table, not an interactive hierarchy. No organization record is seeded or changed.

The session-bound own-access operation takes no target, uses the existing actor validator, and is exposed in the role editor and personal account. 71 legacy IDs plus one new default-denied grant; four legacy IDs remain excluded from ordinary role saves. The shared handler resolves currently effective media/SEO terms from the installed table. Exception editing, audit conflict handling and cross-handler consistency are not yet reconstructed. No role backfill or inherited organization entitlement.

Open: complete static/nested route and operation mapping, register caching, administration dashboard/navigation, organization editing and interactive chart, advanced staff/role management, exception lifecycle, compatibility and owner manual acceptance. Full repository typecheck is not green in the recovery checkout (copied dependency trees, stale generated route types and application diagnostics). No automated acceptance or production checks. Operational scopes, field redaction, advanced permission architecture and final integration remain future work; do not start L13D.1D or L13E.

### L13 reconstruction update — December 24, 2026 (supersedes partial-state notes above)

Local Next source maps retained original L13 application components from before restoration. Recovered and reconciled the administration dashboard/navigation/cache, owner organization editor/chart, internal/QA staff registers, exception management, role administration and audit views with the checked dynamic route. Sixteen standalone admin page entries now authorize on the server; command sign-in and recovery remain public entry points. There are 64 App Router page files including restored security activity, 34 API route files, 22 workspaces and 101 named workspace/page pairs. These are not operation authorization counts.

Compatibility: role arrays without pages.explicit keep legacy domain policy. For ordinary roles opting in, each named page needs its page grant AND existing domain authority; owner-only and QA boundaries are not delegated. Personal security endpoints retain their own eligibility. No backfill or new database migration. Existing session reader and staff profile use the same active-term projection. Normal npm run typecheck (route typegen then strict tsc) and git diff --check passed. The three installed migrations have no diff from dd0af472. No runtime tests, release or database operations.

See docs/L13-API-COVERAGE.md for traced server requirements, dispatch locations and limits. Outstanding: full branch-by-branch authorization attestation, manual functional acceptance, and integration review of permission changes and cache expiry across open sessions. L13D.1D and L13E not started.

Personal security and verification pages recheck their endpoint eligibility in-process before rendering; the staff Security tab also supports audited revocation without changing the account.

## Operational authorization continuation — local source, awaiting acceptance

Two AMITY aggregate report reads (conversation analytics and conversion analytics) are distinct from owner-only policy and telemetry. Document Management now has an opt-in document_ops.explicit restriction over 25 delegated JSON operations, three upload selectors and three lifecycle variants. The shared admin POST handler binds the single validated selector to the request; actor() checks that operation on each session/role lookup. Folder, subfolder, assignment, mailbox, revision, release and provider controls still apply. Existing roles without the marker keep domain access; individual document actions add the marker dependency. No data/role backfill. The document controls require no migration. Removing the marker restores legacy document policy rather than revoking access.

The only proposed SQL file is 20261224140000_welmity_org_delegation.sql, for the 143-version baseline. Review and install atomically before enabling new organization grants; the effective execution user must still be postgres, with only the approved administrative session identities allowed. Existing roles are unchanged. Root authority, role assignment/duplication and exception administration are not delegated.

Open ownership decision: whatsapp-campaign-store uses owner_id for campaign data and events, while the installed campaign worker claim in 20261221120000_welmity_whatsapp_campaign_dispatch.sql checks the queued principal is an active owner. A staff-operated shared campaign requires explicit resource-owner versus acting-staff semantics, including whose revocation cancels a queued send. Do not substitute an owner identity, change the worker predicate alone, or expose a launch grant before both sides agree. No all-workspace coverage claim; independent communications/provider workflows, specialized configuration and staff-administration delegation still require integration.

### Campaign authority / staff administration — development only, partial

`20261224150000_welmity_campaign_authority.sql` follows the pending organization migration `20261224140000_welmity_org_delegation.sql`; the latter was not revised in this pass. Do not install as part of development. Campaign worker and API must be stopped/drained together before atomic migration and coordinated release. Existing nonterminal runs are placed on hold, not deleted. The new SQL records authenticated owner creation/review/launch/reauthorization and the actual cancellation actor, latches authority changes, and retains campaign and delivery history. Checks precede claim, reservation and provider handoff. Held/uncertain provider reservations must not be blindly reset. Rollback is containment: disable worker and sending, preserve the authority ledger and history, fix forward; rolling back only the worker can bypass the new handoff check.

`campaign_ops.view/pause/cancel/reports` authorize a bounded, organization-wide run metadata and aggregate-report projection and confirmed pause/cancellation. `wa_campaign_operator` resolves a live staff session, checks permissions and a fresh login for mutations, shares the existing campaign lock, checks the reviewed row timestamp and audits the true actor. No identifiers for recipients, export, sending or onward delegation. Owner campaign management and release controls remain separately protected. Authorization holds surface in the campaign register and audit, not an automatic administrator notification. Staff session revocation is separately delegable via `staff_sessions.revoke` + `users.read`, not a general user-management privilege. Requires recent sign-in; target must not be self, QA or owner; different role with a strict permission subset; no individual terms on either account. Existing document and organization grants do not imply either new authority. No automatic grants. No application tests, compilation, database checks or migration execution performed.

Remaining: employee authoring, recipient management, approval, launch, reauthorization/resume and export need a resource tenancy decision before sharing owner-partitioned audiences/templates/reviews/recipient data (see installed composite foreign keys and owner RLS). Non-owner financial/communication release controls, broad sensitive IAM, multi-workspace configuration and independent communications coverage remain incomplete. Do not install this as comprehensive delegation or mark accepted.
### Resource-scoped delegation candidate — supersedes the organization-wide operator description above

Development only; not installed or tested. Migration order after the 143 installed entries: `20261224140000_welmity_org_delegation.sql`, `20261224150000_welmity_campaign_authority.sql`, `20261224160000_welmity_campaign_resource_scopes.sql`. Retain both earlier proposals unchanged. Stop/drain workers and API traffic together before any future installation; never expose the intermediate unscoped operator. New app checks for the scoped function. Do not roll back to the older worker or regrant the unscoped function. Contain a failed rollout by disabling dispatch, retaining holds, audit records and uncertain reservations, then fixing forward.

Resource sharing is owner-configurable by employee and resource type, with no backfill. Campaign, campaign report, campaign recipient list, audience group and live template are separate types. Explicitly publish each resource before any delegated use, including organization scope. Assigned requires a separate assignment. Team, department and branch match active dated membership at the designated unit; membership alone is not an access grant. The account form uses UUIDs, not a directory browser. Resource rows for audiences, lists and templates prepare policy only: they do not enable operations on those records. Current scoped consumers: run metadata, aggregate counts (campaign AND report), pause, cancel, and revision-checked draft name/description. The old operator is private to the scoped wrapper. Internal hold notices use the existing MFA-gated security alert centre and audit feed; they do not trigger mail, grant campaign access or release a hold.

`staff_profile.rename` changes only a subordinate employee’s display name. It uses the session-revocation target ceiling, fresh sign-in, stale-name check and audit. Independent account summaries expose email-preparation/mailbox counts and AI routing mode/pause/revision; neither grants provider access. Still incomplete: delegated creation, substantive draft editing, audience/recipient management, template selection, approval, launch, resume/reauthorization, export, current-authorizer ceiling/expiry, DB-bound fresh remaining-audience review, reservation/handoff race review, full sensitive IAM and communications/configuration coverage. No acceptance or release claim. Owner review must include negative cases for direct SQL entry points, unit reassignment, expiry/regrant, stale reviews, and uncertain deliveries before any deployment.
### Delegated planning and staff ceilings — uninstalled, not accepted

### L13D.2C.6 — existing EMS delegation reconciliation

Existing Google Drive/Document delegation remains fail-closed and resource-scoped for view, download, upload, rename, transfer, lifecycle, subfolder, version and document-email operations; owner-only storage diagnostics, retention, reconciliation, credential and policy-assignment controls remain protected. Existing AMITY aggregate analytics and conversion projections now use their registered report grants for non-owner reads, while provider controls, live enquiry/test data, credentials, recovery, release, security, governance and employee sending remain protected. No SQL migration files were changed and no future module was added. No tests, builds, typechecking, database execution, provider calls or deployment were performed.

After the three unchanged pending proposals (140000 organization, 150000 campaign authority, 160000 resource scopes), apply **only after separate owner acceptance** `20261224170000_welmity_delegated_planning.sql`. Do not expose intermediate routines. Drain/stop campaign ingress and workers before a coordinated API/schema/worker release. Leave employee dispatch disabled. Do not roll back to an unscoped API/worker; contain failures with dispatch stopped and preserve reservations, receipts, holds and audits. No existing role or resource is automatically granted.

`campaign-plan` requires a fresh employee session, operation grant and resource scope. Implements empty unshared creation using a shared owner-partition seed and organization campaign scope, scheduling/reference/tag changes, adding a reviewed same-owner audience group, inclusion/exclusion of existing list members, selecting a currently campaign-granted template, and CSV of reference/state/attempts with campaign + report + recipient-list access. Draft changes advance revision and are rejected after launch. Does not delegate consent changes or publish newly created drafts. The worker parks only a confirmed local pre-handoff failure on a still-held run; never treat unknown delivery as unsent.

`staff-limit` configures finite manager/role nominations; `staff-administration` combines nomination, operation grant, recent session, strict subordinate role and protected-target checks. Includes invited creation, activation, suspension/deactivation, assignment between nominated roles, bounded supported individual terms and media/SEO read edits on nominated roles. Existing staff password reset and role creation are not delegated; general permission administration is not complete. Role changes invalidate nominations. New API operations include draft/template email preparation (not delivery or mailbox configuration) and pause-only revisioned AMITY routing (existing edit release gate). Account controls cover campaign planning/export, owner ceiling configuration and routing pause; staff administration and email preparation do not yet have full dedicated delegated forms.

Not complete or release-ready: delegated approval, launch, resume and reauthorization; DB-bound fresh remaining-recipient review including encrypted content, consent, resources and budget; current authorizer ceiling and expiry through provider handoff; full audience/group CRUD and resource browsing; general staff IAM and workspace/integration/security/system management coverage. The reservation function still requires an owner actor; reviews have owner/template-grant composite references. Neither employee impersonation nor relaxing these controls is an acceptable launch implementation. Existing-account password administration additionally needs a ceiling over target-specific resource entitlements, not just role grants. Do not enable delegated sending on the strength of a draft permission. Development consisted of local source edits only, without validation, queries, tests or migration execution.
### Campaign review gate — development proposal only

`20261224180000_welmity_campaign_review_gate.sql` follows the unchanged 140000 organization, 150000 authority, 160000 scopes and 170000 planning proposals. Adds scoped audience management, fresh session-bound planning confirmation, an owner-set expiring review ceiling and a scoped run-status projection. Newly created groups remain private. Adding a contact requires a shared list in the same ownership partition. Group edits do not silently rewrite saved campaign snapshots. The UI distinguishes the planning ticket expiry from the run review's 365-day eligibility limit. Neither is a delegated send grant. The database reservation wrapper checks the live authority row and hold under the worker lock before invoking the private existing reservation body. No migration executed; no records, assignments or release settings changed.

Still blocked: worker claim/assessment/settlement use owner-only RLS and owner-qualified budget/template queries. Employee approval for sending, launch, resume, reauthorization and an enableable employee-send switch are not implemented. The planning ticket checks database state, not decrypted personalized messages or live provider evidence. It cannot be consumed to launch, reserve, or clear a hold. Do not enable employee dispatch or grant EXECUTE on private routines. Before any future release: stop campaign API ingress and dispatch, drain or reconcile outstanding reservations, install reviewed migrations in dependency order without exposing intermediate operator routines, roll API and worker together, then accept owner behavior and negative authorization cases separately. Keep dispatch stopped on rollback; preserve holds and delivery history. No tests, compilation, database queries, provider operations or deployment performed in this batch.
## M02.11B — 2026-12-29 · partial local implementation, publication held

Shared fixed-page rendering now covers the premium home, ten extracted corporate/service views, Treatments, Knowledge, India and the existing Destinations directory. Nine draft languages: ar, fr, bn, ru, es, pt, sw, hi and ur. 0/135 editions accepted. The English text inventory, exact-match draft vocabulary, selected passages and revision binding do not provide full translations. The English selector uses eligible siblings; AMITY presentation and preferred-language selection reuse existing conversation and enquiry infrastructure. English replies, legacy callback attribution, untranslated controls and source/preview discrepancies remain open.

Before considering completion: reconcile all dynamic fields and clinical visibility, translate remaining copy, confirm draft payload limits and review every interaction in the release checklist. Preserve page and shared-shell holds, genuine linguistic and qualified clinical approvals, pending migrations 171–173, 15-English-URL indexing, empty releasedLocales and disabled IndexNow. No automated checks, migration application, release or M02.12 work authorized by this entry. See WELMITY_SEARCH_RELEASE.md §M02.11B.

## M02.11D — 2026-12-29 · local integration, acceptance pending

M02.11C populated 66,798 bundled fields. M02.11D expands that inventory to 69,732 (7,748 × 9), with 135/135 field-complete defaults. This does not measure live CMS/catalogue changes, saved revisions, clinical releases, runtime quality or acceptance. Reviewed/authorized: 0/135.

Local work covers computed controls and outputs, AMITY topic and safety routing, separate callback interface attribution, shared Desk/public rendering and source drift. See WELMITY_SEARCH_RELEASE.md §M02.11D for manual gates, limitations and migration sequence. No release authorization; M02.12 not started.

### M03.5.2 · Hospital files and EMS revalidation — manual acceptance pending

Forward migration 186 extends private Drive mapping and hospital-scoped file operations. Reuses the existing connection, Employee Access, hospital identity, credential boundaries and audit trail. Registration can create a reviewed draft before transfer. Specialized readers use event-driven updates; preserve editing and provider schedules. See M03 blueprint M03.5.2 for Owner gates. No public listing, portal, registration, confidential storage or SEO change. M03.6 not authorized.
