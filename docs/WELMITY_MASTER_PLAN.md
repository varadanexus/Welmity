# WELMITY — Living Master Development Plan
Version: 3.0 | December 2026
Owner: Varada Nexus Private Limited
Status: Working roadmap; scope may evolve with owner approval.

## Baseline
L14 public website closed and live, per 23 December handover. Published code: 01e745d020432346e4719428e7fc2fedb7aface5. Reported migrations: 140/140. Existing EMS, authentication, RBAC, AMITY AI, CRM, Contact Directory, document management, email and WhatsApp foundations must be preserved. These are handover-reported statuses, not a fresh audit. L13 not started; proposed next scope is Advanced Administration.

## Master sequence
The first ten phases follow the owner's requested order. Remaining phases are proposed. Estimates are preliminary working days, not deadlines. Master phase numbers are distinct from historical L-series identifiers.

| Phase | Module | Status | Days |
|---|---|---|---|
| M01 | Advanced Administration Workspace | Next | 4–6 |
| M02 | Public Website Optimization & SEO | Planned | 3–5 |
| M03 | Hospital & Doctor Management + Hospital Portal | Planned | 5–8 |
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
Competitor audit, technical and on-page SEO, structured data, Search Console, Bing Webmaster, Core Web Vitals, international SEO, medical authorship and references, content strategy, conversion, accessibility, trust and patient rights, CMS, SEO dashboard and marketing attribution. Preserve approved L14 design unless changes justified. Publish verified hospital and pricing data after M03/M04.

### M03 — Hospitals & doctors
Internal workspace: lead conversion, directory, onboarding, empanelment, verification, accreditation, doctors, specialties, facilities, relationship managers, agreements, availability, quality, publishing, communication and analytics.
Hospital portal (proposed Provider Connect): organization registration/profile, documents, users, doctor profiles, incoming assigned cases, consent-scoped records, signed medical opinions, consultations, acceptance/decline, visa letters, arrival, admission, progress, discharge, follow-up and analytics.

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
Design and agree Advanced Administration Workspace scope. Inspect existing implementation before changes. No implementation or deployment authorized by this document alone.
