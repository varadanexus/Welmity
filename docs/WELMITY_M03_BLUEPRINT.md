# WELMITY · M03 — Hospital & Doctor Management

**29 December 2026 · M03.2 foundation checkpoint.** [Master plan](WELMITY_MASTER_PLAN.md) · [Publication contract](../SEO.md). Later workspace and portal descriptions are requirements, not live capabilities.

**Decision:** Extend the two existing EMS workspaces. A hospital listing represents one operating site, not a group. One clinician can serve many sites. A partnership determines service eligibility; it is neither permission to log in nor consent to publish. India is the first treatment market, not a database constraint. Do not build a second CRM, file store, inbox, permission editor or SEO engine.

## 1. Source assessment and reuse

Paths below are repository-relative. SQL names identify inspected migration suffixes under `supabase/migrations`; they do not assert live row counts.

| Evidence | Keep | Missing or unsafe to assume |
|---|---|---|
| `20261215155332_welmity_public_catalog.sql`, `20261215175532_welmity_hospital_management.sql`, `20261216064032_welmity_doctor_management.sql`; `src/lib/admin/{hospitals,doctors}.ts` | Slug-keyed private masters, UUID child rows, version checks, evidence review, verification invalidation, publish/withdraw and public provider/profile projections. Both masters imported prior catalogue entries. | A legacy slug, published version or nonempty reference is not proof of identity. Establish provenance before reuse. Existing register/option reads capped at 500 are not complete pagination. |
| `src/app/admin/{hospital,doctor}-workspace.tsx`, `src/lib/admin/{hospital,doctor}-fields.ts`, `src/lib/lead-groups.ts` | Draft and review forms, hospital leads/onboarding enquiries, group and branch names, India location fields, facilities, beds, ICU, credential dates, qualifications, schedules, affiliations and private terms. | Group names are not entity keys. Guide slugs are not specialty or procedure identities. Need conversion, branch ownership, structured capacity, credential applicability and affiliation-specific schedules. |
| `20261216065721_welmity_pricing_packages.sql`, `hospital_commercial`, `doctor_commercial` | Hospital-linked treatment pricing, packages, contact and agreement references, currency, fees, dates and negotiated terms. | References are not signed evidence, amendment chains, legal clearance, invoices or authority to pay. |
| `20261216073457_welmity_test_portals.sql`, `src/lib/admin/test-portals.ts`, `src/app/api/welmity-test-portal/route.ts`, `src/app/portals/hospital/page.tsx` | Isolated synthetic account/session exercises and existing unavailable public entry. Reuse reviewed security primitives, not the test route. | No production hospital tenancy demonstrated. Never migrate test principals, assignments, OTPs or synthetic operations records. Do not classify all provider masters as genuine or synthetic without reconciliation. |
| `src/app/admin/{command-navigation.ts,employee-access.tsx,register-authority.tsx}`, `src/lib/admin/{ems-access,ems-access-db,kpi-authorization}.ts`, `owner_employee_access_authority.sql` | CC01 registry, page and action grants, employee limits, server projections and scoped KPIs. | New pages, summaries, related-object selectors and exports must enforce the same scopes. Review existing write prerequisites rather than asking users to unlock unrelated pages. |
| `drive_document_registry.sql`, `src/lib/admin/{document-pages,drive-documents,contact-directory,zoho-connectivity,communication-access}.ts`, `whatsapp_staff_read.sql` | Shared Drive registry/version patterns, directory categories, Zoho mailbox and WhatsApp conversation permissions. | Drive currently accepts non-confidential categories and excludes hospital record linkage. A directory match is not consent, proof of representation or inbox access. |
| `src/app/{hospitals,doctors}/[slug]/page.tsx`, directory pages, `src/lib/catalog-server.ts`, `src/lib/server/{search-config.mjs,search-entities.ts,search-policy.ts,indexnow.ts}`, `search_delivery.sql`, `owner_translations.sql`, `search_register.sql` | Existing public detail readers, routes and metadata; M02 language eligibility, aggregate inventory, delivery queue and recovery. | Both families are currently excluded from search release. Existing routes and local metadata do not establish participation in the M02 inventory. |

## 2. Final workspace structure

Keep existing route IDs and deep links. Sections below are navigation groups; record-specific tabs share the selected record, not separate copies. Promote a tab to an independently grantable page where visibility differs. The two overview pages link each metric to the same filtered register. No synthetic activity or zero for unavailable data.

### Hospital Management

| Page or group | Responsibilities |
|---|---|
| Executive overview | Assigned pipeline, incomplete onboarding, expiring evidence and agreements, active branches, publication exceptions and recent authorized changes. Show group and site counts separately. |
| Register & onboarding (`hospitals`) | Convert an eligible CRM enquiry once or register directly; search duplicates, assign manager, collect missing information, submit, return with reason, verify or reject. Keep lead history and conversion link. |
| Groups, legal entities & sites | Group tree, individual organizations, legal names, ownership, registration jurisdiction, operator history, branch addresses, service locations, timezone and public contact points. |
| Clinical services & capacity | Departments, specialties, supported treatment references and affiliated roster; dated beds, ICU, operating theatres, diagnostics, facilities and equipment, with source and availability. International desk, interpreter languages, remote opinion capability and travel-assistance contacts, not service guarantees. |
| Credentials & documents (`hospital-credentials`) | Site/entity-specific accreditations, licences and certifications, issuer, evidence version, effective date, expiry, renewal owner and review reason. Distinguish optional badges from mandatory operating eligibility. |
| Contacts & communications | Named representatives, verified authority and dates, role, preferred language and channel; open permitted Zoho correspondence or WhatsApp conversation. Separate private contacts from public listings. |
| Partnerships & agreements | Prospect → qualification → negotiation → contracted → active; record lost, suspended, expired or terminated outcomes. Manager, next action, covered sites/services, MoUs, signatories, executed versions, amendments, notice deadlines, renewal and termination reasons. |
| Commercial (`hospital-commercial`) | Restricted rates and referral terms by agreement, scope, currency and effective interval. No automatic commission, referral incentive, settlement or public price. |
| Portal administration | Invite, verify, assign site authority, expire, revoke and inspect session history. Review incoming changes against current revisions. |
| Public profile | Approved copy, verified claims, consented media, preview, translations, release status, withdrawal and broken-link warnings. |
| Reports & history | Conversion by cohort, onboarding age, renewals, capability coverage and publication gaps. Filter by manager/site/date. Show revision differences and attributable audit events separately. |

### Doctor Management

| Page or group | Responsibilities |
|---|---|
| Executive overview | Unique clinicians, onboarding status, expiring registrations, incomplete affiliations, available schedule coverage and publication exceptions. Never count appointments as distinct doctors. |
| Register & onboarding (`doctors`) | Direct intake or proposed roster entry, identity matching, preferred and legal names, languages, biography, qualifications, training, dated experience, contacts and publication consent. |
| Credentials & documents (`doctor-credentials`) | Issuer and jurisdiction, professional registrations, licences, qualifications, evidence revisions, validity, verification and renewal. Distinguish reviewed experience from self-reported claims. |
| Clinical expertise | Specialty/subspecialty hierarchy, clinical interests and treatment references, with evidence and site-specific privileges. Expertise alone does not prove availability at a hospital. |
| Affiliations (`doctor-affiliations`) | Many concurrent hospitals and branches, department, designation, appointment dates, authority and verification. End one appointment without deleting the clinician or revealing other affiliations to that hospital. |
| Availability (`doctor-schedules`) | Affiliation, consultation mode, local slot rules, duration, exceptions, effective dates and conflict flags. Not a booking engine. |
| Consultation terms (`doctor-commercial`) | Private fees, currency, agreement scope, validity, exceptions and history. Do not infer a patient quote. |
| Contacts & communications | Restricted contact methods, verified representative, consent and existing channel links; no patient content in profile history. |
| Public profile | Consented biography, photograph, verified qualifications, current public affiliations, localized preview, publication and withdrawal. |
| Reports & history | Credential coverage, conflicting schedules, affiliation changes, renewal workload and scoped revision/audit history. |

## 3. Proposed data model and lifecycle

Logical entities, not migration instructions. Extend existing tables or use bridge tables; never create competing masters. Use stable opaque IDs internally, immutable legacy slugs for compatibility, scoped foreign keys and optimistic revisions. Working records, verified revisions and released public snapshots are distinct.

| Relationship | Key rules |
|---|---|
| Optional `hospital_group` → `legal_entity` → `hospital_site` | A standalone operator needs no dummy group. A site maps 1:1 to `hospital_master.slug`; `site_operator` dates legal responsibility, with one current primary operator. Explicit group membership is not transitive access. Model addresses, legal ownership and service locations separately. |
| `provider_intake` → CRM reference → site or clinician | Unique source/conversion key prevents duplicate retries. Direct entry has no fabricated lead. Retain source, owner, status, missing items and decisions. Match entities by jurisdiction and verified registration, sites by operator and location. |
| `department`, `specialty` (parent optional), `site_service`, `site_capacity`, `international_service` | Site-scoped service and equipment facts carry units, observation dates and evidence. Map legacy guide slugs through a crosswalk; bind M04 treatment IDs only when available. |
| `doctor_master` ↔ `doctor_affiliations` ↔ `hospital_master` | Add stable clinician identity and site references alongside existing slug FKs. Match verified registration by jurisdiction + issuing authority + normalized identifier, not name alone. Prevent overlapping duplicate appointments for the same doctor/site/department/role. Allow different simultaneous appointments. |
| `qualification`, `doctor_specialty`, `affiliation_service`, `doctor_schedules`, `schedule_exception` | Qualify specialties independently of site privileges. Link on-site schedules and relevant `doctor_commercial` terms to the affiliation. Do not guess a site for legacy schedules. Surface conflicts without exposing another tenant’s calendar. |
| Existing credential tables → `evidence_link` → approved document version | Record holder, type, source, validity, verifier, decision and review date. Explicit open-ended validity differs from unknown expiry. Enforce holder and tenant integrity; never trust a free-text reference as evidence. |
| `provider_contact` ↔ `representative_mandate`; `partnership` → `agreement` → `agreement_version` | Link Contact Directory identities, not mailbox copies. Mandates define scope and dates. Contracting parties, site coverage, executed evidence, supersession and notice dates are immutable per executed version. Link existing commercial rows to specific versions; amendments preserve earlier obligations. |
| `portal_principal` → `membership` → `membership_site`; `invitation`, `portal_session`, `submission` | Individual identity, explicit tenant and branch grants, expiry and revocation. Submission stores base revision, permitted differences, disposition and idempotency key. No EMS principal inheritance. |
| `provider_revision`, `publication_dependency`, release snapshot and existing audit | Record actor type, scope, time, action, reason, source and revision references. Protect sensitive diffs; audit logs exclude evidence bodies, secrets and unnecessary personal data. Reuse public `welmity_providers` and hospital/doctor profile projections. |

**International model:** Country and jurisdiction on each legal registration and site, flexible address components, local names and scripts, international phone formats, IANA timezones, local civil dates for validity, UTC event timestamps and currency-tagged decimal amounts. Start with Indian market rules and INR defaults; configure accepted issuers, required credentials, language eligibility and currencies per market. A representative’s language does not determine jurisdiction.

**Reconciliation and rollback:** Before any future import, inventory slugs, shared public namespace collisions, duplicates, orphaned evidence, schedules, pricing links and synthetic/unknown provenance. Quarantine ambiguous rows; require an attributable merge decision, preserve aliases and rebind references transactionally. Add nullable mappings first, backfill in resumable batches, reconcile counts and relationships, then enforce constraints. Cut over readers behind a reversible gate; retain old keys and projections. On mismatch stop writes to the new path, revert readers, reconcile intervening revisions and withdraw unsafe projections. Never roll back a revocation or restore an expired claim.

**Independent states:** Saving a draft never publishes it. Verify the exact revision; material changes invalidate affected decisions. Keep a prior release only while its underlying facts remain valid. Check expiry on reads and delivery, not just reminders. Optional accreditation expiry removes that claim; loss of required credentials, mandate, contract or consent disables only the dependent functions. Ending the last eligible doctor affiliation withdraws the public profile; reinstatement rechecks every dependency.

## 4. Employee Access and security

**User → Workspace → Page → Full / Custom / No Access → permitted actions.** Keep the accepted editor, registry, route inventory and server enforcement aligned. No new general provider role, parallel entitlement system or mandatory reviewer for routine edits.

- **Full** grants every supported business action on that page within assigned scope, including necessary read/write prerequisites and narrow lookup projections. For example, Full on affiliations allows choosing eligible sites without granting Hospital Management or commercial access. Full on a commercial page includes its supported financial actions; Full on a profile does not expose terms.
- **Custom** grants selected operations and their minimum technical prerequisites, shown together in the editor. Map view, create, edit, verify, reject, publish, withdraw, archive, restore, history, export and portal administration only where supported. Do not silently grant broader edits. **No Access** denies routes, APIs, counts, autocomplete, exports and indirect access. Denied dependencies provide no protected fields.
- Intersect action with current employee, assigned organization/site, record and field scope. For links check both ends. Enforce server-side before querying, counting, signing downloads or mutating; apply database policies and restricted roles as defense in depth. Reject stale versions, expired sessions and revoked assignments. Log sensitive reads, decisions, downloads and exports with minimal identifiers.
- Owner protections, MFA, credential validity, contact consent, document policy and existing communication send/inbox controls remain independent safety boundaries. Full never changes these. Preserve Assigned Only versus Entire Inbox and mailbox/alias scope. Use the existing compose or thread route only when authorized, confirm recipient and consent, and leave delivery history in the channel. No automatic outreach on conversion.

## 5. WELMITY Partner Connect and WELMITY Doctor Connect — independent trust boundaries

1. **Enrollment:** Verify representative mandate and hospital relationship out of band. Send a short-lived, single-use invitation bound to recipient, tenant, permitted branches and intended capabilities. Provide individual accounts for multiple representatives; no shared credentials. Hospitals request additional users; WELMITY alone provisions accounts and changes scope. Scope changes, recovery and offboarding are audited.
2. **Authentication:** Reuse vetted password, MFA, session timeout, rate-limit and recovery patterns. Use a distinct production identity realm, session store, cookie audience and API namespace, not EMS or test sessions. Require secure HttpOnly cookies, origin/CSRF checks, session rotation, revocation and step-up for sensitive account changes. No weakening of existing Access/MFA policies.
3. **Authorization:** Resolve the active membership server-side every request. One tenant context at a time; switching reauthorizes and clears cached state. Bind tenant and site through queries, joins, row policies, file links, search, counts, exports and audit views. Deny by default, including guessed object IDs. Never expose sibling sites by group name, unrelated affiliations, internal notes, rates, referral economics or employee rights. Suspension immediately revokes affected sessions, outstanding invitations and file access.
4. **Self-service:** Home, branch details, clinician roster, proposed services, evidence submissions, authorized correspondence, users and submission history. Representatives propose differences, not master writes. Compare base revision, resolve conflicts, return corrections or accept into EMS draft through existing controls. No direct verification/publication. Do not expose shared inboxes; show only explicitly addressed partner messages.
5. **Files:** Keep restricted content outside the present Drive registry. Until a confidential path is approved, disable restricted uploads and use opaque references only. A future path requires isolated storage, quarantine, validation of type/size/content, scanning, encryption, version binding, per-request download authorization, expiry, retention and deletion controls. No public links or inherited folder browsing. No automatic transfer of inbox attachments.
6. **Future only:** Patient referrals, signed opinions, quotations, admission, discharge, follow-up and settlement views remain disabled. A hospital partnership is never permission to access patient records. Require separate case assignment, purpose, consent, expiry and revocation before any future case projection.

## 6. Integration ownership

M03 owns verified identities, affiliations, mandates, capabilities and relationship state. Exchange stable IDs, revision, effective dates and minimal status; deduplicate retries by source and revision. Consumers recheck eligibility at use time rather than relying on a stale event.

| Module | Boundary — no implementation in M03.1 |
|---|---|
| M04 Treatments, pricing & packages | Owns treatment masters, tariffs, inclusions, packages and quotes. Reference site capabilities and eligible clinicians; never duplicate price logic. |
| M05 International travel | Consume destination, location, languages and assistance capabilities; travel records, visa logistics and bookings stay in M05. |
| M06 Referral partners | Owns referral organizations, attribution and referral authorizations. Reference eligible hospitals, not internal agreement files. |
| M07 Patient operations | Owns patient identity, cases, consent, matching, opinions and admission coordination. Return only assigned, authorized case projections to the portal. |
| M08 Continuity | Owns handover and follow-up plans. Reference the responsible clinician and site; reassign on eligibility loss. |
| M09 Finance | Owns invoicing, reconciliation, billing and settlement. Consume authorized effective terms by revision; no payment triggered by affiliation or referral alone. |
| M10 Legal & compliance | Owns policy, templates, legal holds and compliance decisions. M03 maintains operational evidence, expiry and executed references; no implied legal approval or signing service. |

## 7. Public catalogue and automatic SEO

1. Keep existing search exclusions until explicit release. Produce one allowlisted public projection per approved revision. A hospital needs verified operator/site, current required evidence, approved listing and accurate partnership disclosure. A doctor needs verified identity, current registration, publication consent and at least one eligible affiliation. Exclude synthetic, ambiguous and unverified records. Never expose private contacts, internal identifiers, raw evidence, contracts or commercial terms.
2. Preserve `/hospitals/[slug]` and `/doctors/[slug]` and their directories. Use one canonical doctor URL across branches. Render approved facts, specialty/location filters, reciprocal links and scoped enquiry routing; omit unverified badges, invented ratings, unavailable services and empty location combinations. Do not index arbitrary filter permutations.
3. Register both families in the M02 entity enumerator, renderer, revision dependencies, runtime preparation, metadata, structured graph, Translation Desk, scoped inventory and sitemap. Use appropriate Hospital/Physician descriptions consistent with visible facts; WELMITY remains the facilitator. Review host redirects, exclusions and canonical consistency together, not a blanket allowlist change.
4. English is unprefixed and x-default. Only complete, current, separately published equivalents receive localized URLs and reciprocal alternates. Invalidate affected translations on source change. Do not multiply every provider by ten automatically. Azure Translator stays deferred.
5. Approved changes invalidate dependent pages and caches, refresh sitemap/inventory and enqueue eligible additions, updates and removals through existing IndexNow budgets, queue, acknowledgement and recovery. Preserve legitimate redirects; withdraw ineligible content without unrelated redirects. Reconcile deltas against the accepted 1,300-URL baseline. Publication and notification do not establish indexing or rankings.

## 8. Experience, performance and resource envelope

- Use CC01 navy/teal/white and restrained gold, compact responsive tables/cards, keyboard-accessible filters, visible state labels, scoped quick actions and revision-aware detail panels. Preserve client navigation and filter position. Show the shell immediately; load independent, permission-filtered aggregates with separate failure states and source timestamps.
- Proposed starting bounds, not measurements: 25 results per cursor page, at most 60; 10 suggestions per scoped lookup; one selected detail and tab at a time. Stable sort with ID tie-breaker. Index authorized scope plus status, expiry and ordering keys. No complete roster, translation, attachment or inbox fetch for dashboards.
- Reuse the authorized session. Deduplicate identical in-flight reads, abort obsolete reads, never cancel an already submitted write as though rolled back. Cache only non-sensitive summaries in memory, initially up to 16 entries for 30 seconds, keyed by session, access revision, tenant/site, page and filters. Evict on mutation, expiry, logout or scope change; never persist private records in browser storage. No new polling. Target ~200 ms cached navigation and ~1–2 s ordinary reads where feasible, unverified.
- Plan for existing Netlify/Next.js, Supabase PostgreSQL, approved Drive categories, Zoho, WhatsApp and M02 delivery infrastructure. No new service or spend assumed. Start with indexed queries, dashboard-derived due lists and bounded background batches only where authorized. Keep files out of database rows and bundles. Forecast storage from sites + clinicians + affiliations + revision/audit growth, file bytes × versions, and published locales; forecast request load from concurrent staff and portal sessions. Check database connections, storage, egress, function duration, build size, delivery and messaging headroom before rollout. If limits are insufficient, reduce pilot scope or defer the capability; no automatic paid upgrade.

## 9. Owner decisions and sequence

**Owner decisions, 29 December 2026.** Both portals belong to M03. Registration is free; no registration or membership payments. Hospitals register publicly (applicant only) or through EMS. Doctors register publicly, by hospital invitation or through EMS and may finish registration while awaiting affiliation. Only WELMITY creates and provisions operational hospital accounts; hospitals can request users, never grant privileges. Applicants cannot self-promote or claim existing access by matching a name.

All eligible verified providers may be listed, with partnership distinctly labeled, never required for listing. Portal edits require WELMITY publication; authorized EMS staff edit, verify and publish directly within scope. Doctors require at least one current confirmed eligible hospital affiliation for operations and listing. Require both parties or an authorized, justified, evidenced and audited EMS exception. Suspend portal access, partnership, publication or an affiliation separately; retain history and revisions.

Website profiles only, no generated PDF brochures. Support flexible commercial models, electronic execution and manually signed uploads behind approved document security. Secure messaging, Zoho email and WhatsApp reuse existing permissions. Proposed defaults: factual comparisons without invented rankings or public stars, primary and additional relationship managers, configurable renewal conditions and independently scoped doctor agreements.

| Phase | Scope and boundary |
|---|---|
| M03.1 | Architecture and initial blueprint (`a1020428`). |
| M03.2 | Network identity, private database extensions, permissions and reconciliation. Stop before M03.3. |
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

## 10. M03.2 implementation boundary

Migration 183 (`20261229100000_network_foundations.sql`) extends existing keys in private `welmity_network`, not a second editable catalogue. The aggregate preflight found one row in each of eight legacy tables, zero public providers, zero shared hospital/doctor slug collisions and zero cross-doctor issuer/reference conflicts. One hospital test account is isolated. These counts establish neither provenance nor credential validity. Both masters start unknown, portal disabled and unreleased; no inferred group, registration, approval, assignment, affiliation decision or claim. No import or merge. Evidence-led review must classify genuine, historical, duplicate candidate, QA or synthetic records. Resolve ambiguous credentials and aliases manually with authorized decision history before import; matching names never suffice.

- `identity_state` gives each site or clinician a stable UUID; new master inserts bind automatically. `organization` and dated `relationship` model optional groups, legal owners and operators. `manager_assignment` never grants access. Keep legacy verification and public revision controls: registration, verification hold, partnership, portal and consent-bound listing are independent. Private `journal` keeps extension revisions, not document bodies. Correct by new revision, never overwrite history.
- `registration_key` binds jurisdiction and authority to a credential version. `profile_claim` never transfers login or ownership. `affiliation_decision` binds origin, department, scoped confirmation references or justified override to the current appointment version. Confirmed legacy review alone is insufficient. Ended appointments stay closed. `schedule_scope` checks both versions and clinician. Operations must use `doctor_ready`; publication additionally checks consent and approved revision. Recheck linked hospital eligibility at public read. Keep all search exclusions. No automatic clearance path; until future reconciliation and release work, old publish attempts fail closed. Review local civil-date and required-credential rules before market rollout.
- `/admin/hospitals/{hospitals,hospital-credentials,hospital-commercial}` and `/admin/doctors/{doctors,doctor-credentials,doctor-affiliations,doctor-schedules,doctor-commercial}` retain the existing page registry and `/api/welmity-admin` authorization. Use `emsOptions`/`registerDependencies` for Full and Custom; masters separate verify and publish/withdraw, evidence pages separate verify/reject/archive/restore, terms require financial scope. No new role or automatic grant. `networkAccess` prepares scoped actions, slug/name keyset lookups (25, cap 60) and explicit affiliation verification exceptions. Database rechecks session, effective grants, scope, versions and evidence reference. No new endpoint; use only inside existing authenticated EMS transactions. Validate opaque evidence against approved secure storage before wiring exceptions. Legacy 500-row readers are not replaced in this phase.
- `principal` separates partner/doctor realms and applicant/operational types. `membership` requires explicit WELMITY provisioning; organization membership never expands to sites. No account conversion, credentials, session issuance or portal grants. Future requests must revalidate realm-specific session, MFA, revocation, membership expiry, site or clinician link, provider portal gate and action. Allow own pending onboarding only before operational eligibility. Never share cookies, token stores or audience across either portal, EMS or synthetic test sessions.
- Rollback: keep old readers, disable new writers and revoke the narrow override entry if needed by authorized forward migration. Preserve IDs, journal, withdrawal and quarantine. Compare version mappings before restoring any consumer. No destructive down migration. Resolve duplicate authority, credential policy, pilot limits, free-tier headroom, confidential storage, legal review and tenant isolation before release. Combine compatible stages later with approval; previous time estimate is not a commitment.
