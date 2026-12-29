# WELMITY · M02 Search & SEO release record

## M02.15 · 29 December 2026 · Closed by Owner acceptance

The Owner confirmed **10/10 manual checks passed** on the published M02.14J.1 correction, including initial loading, cached navigation, all 14 views and the complete 1,300-URL inventory. This is manual acceptance, not a latency benchmark or a new production test. M02.15 records closure only. This status supersedes conflicting historical checklists below; they are not instructions to repeat migrations, activation or publication.

### Production history

- M02.14C.1C activated incremental IndexNow delivery and recovery for the initial English scope. M02.14E.2 and F expanded publication to 130 English URLs and nine additional languages. M02.14H.4 established isolated reporting infrastructure (migration 180). Google Search Console and Bing Webmaster Tools now use read-only OAuth with automatic daily reporting enabled; CSV remains available.
- M02.14I (`69632533`) updated navigation and reporting. M02.14J (`75942a63`, deployment `6b3404b8388d696495efc96a`) shipped with snapshot totals (181) but failed acceptance: six views returned HTTP 503 when the cross-language translation query timed out (PostgreSQL `57014`).
- M02.14J.1 (`ae6a824367d353f75d77270e492b3b9349c882ac`) was published to www.welmity.com, Netlify `6b340a898bda02952481e5b1`, ready with exact commit confirmed. Migration 182 (`20261229090000`) added the restricted register with function-local query planning. Migration 181 was retained. Aggregate reads, isolated dashboard failures, explicit unavailable states, 60-record windows and selected translation batches of up to 16 replaced the failing ordinary read path. Retained views, request sharing and hidden-view cancellation reduced redundant work.

### Accepted scope

| Area | Delivered capability |
|---|---|
| Technical and dynamic SEO | Public eligibility, automatic metadata and structured data, canonical URLs, redirects, sitemap, crawler controls and private-route exclusions. |
| International and editorial | English plus Arabic, French, Bengali, Russian, Spanish, Portuguese, Swahili, Hindi and Urdu. Clinical Editorial and Translation Desk support revision history, controlled publication and withdrawal. Publication does not certify clinical or linguistic review. |
| Reporting and delivery | Cached daily performance trends and on-demand breakdowns, incremental IndexNow notifications, acknowledgement history, queue reconciliation and scheduled recovery. |
| Research | Keyword opportunities, backlink and outreach records, competitor intelligence and content analysis. Research records do not establish acquired links. |
| Security | Employee permissions, server-side authorization, audited changes, restricted database roles, isolated reporting Worker, Cloudflare Access and MFA. Reporting access does not confer publishing rights. |

**Six corrected views:** Search & SEO Overview, Strategy Overview, Page SEO Manager, Content Intelligence, Search Indexing and Structured Data.

**Eight retained views:** Search Performance, Keywords & Opportunities, Technical SEO, International SEO, Redirect Management, Backlinks & Outreach, Competitor Intelligence and Settings.

**Operating boundary:** Monitor reporting freshness, delivery failures and external search observations separately. Published URLs, sitemap inclusion and IndexNow acknowledgements do not establish indexing, rankings, organic traffic or backlink acquisition. Microsoft Azure Translator remains explicitly deferred and does not block closure. Future catalogue modules must follow [SEO.md](../SEO.md).

## M02.14F — multilingual release policy

Migration 179 enables the nine additional languages. A language switch does not publish a draft. Owner may save and directly publish current complete translations in Website Management → Translations, individually or in groups of 25. Staff permissions and optional review stages remain separate. Withdraw before editing a live translation. A source change removes stale language versions from current discovery; open the new edition, compare history and save before republishing. New eligible public entities enter the register through English enumeration. Register new route families, display fields, controls and revision dependencies before release.

The one-time `scripts/release-editions.mjs` prepares transactional data from production public sources, not a migration or recurring automatic publisher. Never commit its output. Keep full private snapshots. A dictionary marker in the public projection requires exact dictionary reconstruction and the original fingerprint. EMS edits use full current copies instead. Keep rendered translations in sync with source inputs, and do not claim clinical or linguistic review. IndexNow remains governed by the existing delivery budgets and events. Sitemap and delivery are not proof of indexing. Owner manual acceptance pending.

## Historical release and Owner checklist (not authorization)

## M02.14E.2 — current English informational policy (supersedes conflicting historical gates below)

Deploy the compatible reader first. Apply guarded migration 178 only to the identified production project after READY. Release 113 existing public originals and two fixed warning pages; do not publish private review drafts. Append system history and audit entries for this explicitly Owner-authorized migration, not invented employee activity. Existing 15 fixed URLs remain separately governed.

EMS → Clinical editorial → open a guide or select candidates → Review selected readiness → Publish as information (Owner only). Original copy uses full page tools. Edited releases show only saved title, summary and body plus safety notices and disclaimer. No dates, evidence, signatures, approvals or reviewers required. Optional reviewed publication retains its own verification requirements. Edits, source changes, suspension or withdrawal suppress managed pages; reopen and reconcile as necessary before republishing. Never roll back to a reader that ignores tombstones.

Owner acceptance pending: inspect both safety pages, edited and original layouts, worksheets, permissions, withdrawal, audit, sitemap, metadata, discovery and delivery ledger. Retain private route exclusions, locale holds, trusted dispatch, budgets and duplicate suppression. Neither eligibility nor submission establishes search-engine indexing.

## M02.14C.2D · 29 December 2026 · Google reporting finalization

Current reporting path is native Google Search Console plus EMS CSV import. Open the Search Performance dashboard link for `sc-domain:welmity.com`, export a Performance report, or use the downloadable normalized header `day,kind,label,clicks,impressions,position`. Preview validates dates, dimensions, registered paths, numeric values and duplicates without writing; import then replaces only the included bounded snapshots. The workspace shows imported coverage, last observation, stale/partial/incomplete labels and date-range comparisons. Calendar dates are America/Los_Angeles, including DST transitions.

Automated API synchronization is **deferred**, not failed: the existing read-only Google adapter remains disabled until a suitable credential-isolation boundary is approved. Do not add credentials, Vault accessors, Workers, paid services, privileges or migrations. Preserve the existing retention, 600-snapshot/8 MiB bounds, 24-attempt budget, duplicate protection, EMS permissions and `report_import` audit event. Manual Owner acceptance remains required after production publication.

## M02.14C.3 · 29 December 2026 · Bing Webmaster reporting finalization

Bing automation is also **deferred**, not failed. Microsoft OAuth requires a client ID, client secret and refresh token with `Webmaster.read`, but does not isolate those secrets from the current Netlify/free deployment boundary. Do not configure Bing credentials or enable the API adapter. The Search Performance source defaults to CSV for Bing; API remains selectable only to inspect historical cached API observations.

Use the native Bing Webmaster dashboard link and export Reports → Page Traffic, Query Traffic or Rank & Traffic. Native imports require Date, Clicks, Impressions and Avg. position; the normalized template is `day,kind,label,clicks,impressions,position`. Preview performs no write and validates dates, dimensions, registered paths, numeric values and duplicates. Bing dates are retained exactly as provider-exported calendar dates; no America/Los_Angeles conversion is applied. Coverage, last imported date, period comparison and missing/incomplete labels remain subject to the existing retention, storage bounds, budgets, permissions, duplicate protection and `report_import` audit event. No migration, credential, paid service, privilege change, IndexNow change or M03.

## M02.14C.1C · 29 December 2026 · released and conditionally activated

Direct execution supersedes signed HTTP signalling. Production commit `c89207bf74cb5f7e6c1b3b22c37e5c19d9313238` is published as deployment `6b337fdb75c248ab4b8269ba`. The public key is configured only in production, no signing secret exists, and the existing database delivery switch was enabled after the mandatory release gates passed. Manual acceptance remains pending; no Google integration or M03.

## M02.14C.1 · 29 December 2026 · production preflight

Baseline `38168f64454a1932a34ff437fecf27fa4d625e47`, deployment `6b337529c22004faf08b8be1`. Delivery migration 171 installed; 177 migrations total. Owner authorized configuration and activation, not a scope exception or paid upgrade. Netlify account reports `env_var_scopes.included=false`. Production context and secret masking do not isolate the signing secret from builds. No keys configured, ledger disabled and empty, no provider response. Six-hour recovery schedule present.

Historical blocker: private signing material could not be isolated. The new design removes it rather than expanding credential exposure.

## M02.13 · 29 December 2026 · local source only, acceptance pending

**No activation.** Review 171–175 in order before `20261229030000_search_intelligence.sql` (176). All six unapplied. Verify project `gokdkwtgudroxvkmibmn`, postgres:5432, system `7709920285411005668`, 175 entries ending `20261229020000`, restricted runtime, grant function and revision trigger. Do not bypass guards. Check new RLS policies, seed revisions, duplicate index and private-only reads before authorizing any release. No change to the public views, clinical review, consent, 15 eligible English paths, empty locale release or disabled IndexNow. Historical translation field counts are not approval.

### Private access and workflows

Use User → Search & SEO → page → Full / Custom / No Access. Page open and read precede actions. Performance separates sync, CSV import and connection settings. Backlinks separates write, import and bulk (both also require write), and export. Competitors has independent write. No new legacy SEO, QA or password-change access. Review audit events, revoked grants during sync, stale revisions, and role matrix with Owner and delegated accounts. Page readers see private research including history; restrict grants accordingly. Do not enter patient data, credentials or confidential contacts. Use approved business contacts only.

176 proposes 12 M02.4 competitor observations and 13 outreach research rows dated 28 December (prospects or archived exclusions, **not acquired**). Initial snapshots have no staff actor; runtime revisions require one. Check mandatory dates, employee eligibility, duplicate source/destination, evidence and verification date for Acquired, due flags, latest 30 revisions and all seven stages. Due reminders are in the register, not scheduled mail. Compose opens separately with send permission, no recipient transfer or automatic send. Review eligibility and zero cost before any outreach. Check active competitor opportunities only with both relevant page permissions; keyword drafts require explicit review and save. No scraping or automatic publishing.

### Optional read-only reporting

Leave disabled by default. After separate Owner approval, use dedicated server-only OAuth grants for verified properties. Provision `WELMITY_GSC_` or `WELMITY_BWT_` plus each of `CLIENT_ID`, `CLIENT_SECRET`, `REFRESH_TOKEN` in protected production function settings only. Never paste credentials into EMS, CSV, logs or source. Consent and secret rotation happen outside EMS. Verify granted scopes independently (refresh responses can omit scope). Require `WELMITY_SEARCH_REPORTING=enabled`, canonical HTTPS host and admin origin, production Netlify site identity, EMS enabled and explicit sync. Disable in EMS, remove switch and revoke grants at provider to disconnect fully. No automatic refresh job, submissions, writes or API keys.

- Google `sc-domain:welmity.com`: offline `https://www.googleapis.com/auth/webmasters.readonly` only. Final web Search Analytics in Pacific dates, daily totals or date plus query/page/country/device. Two 250-row pages via startRow, not exhaustive. Sitemap list and indexed URL inspection, not live tests. Site limits documented: Analytics 1,200/min plus load limits, inspection 600/min and 2,000/day. References: `https://developers.google.com/webmaster-tools/v1/searchanalytics/query`, `/webmaster-tools/v1/sitemaps/list`, `/webmaster-tools/v1/urlInspection.index/inspect`, `/webmaster-tools/limits`, `/identity/protocols/oauth2/web-server`.
- Bing `https://www.welmity.com`: `Webmaster.read` only. OAuth refresh uses the documented refresh example's grant_type, not the conflicting table. Verify before activation. `GetRankAndTrafficStats` daily across verticals, `GetPageStats` and `GetQueryStats` weekly updates (preserve returned dates and impression position), `GetFeeds`, `GetCrawlStats`, `GetUrlLinks` pages 0–19 for a registered URL. Filter dates locally; no invented device, country, total position or acquired links. No numeric reporting quota confirmed. References: `https://learn.microsoft.com/en-us/bingwebmaster/oauth2` and `https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi` method pages.

Compare like sources only. API and normalized UTF-8 CSV are separate per provider. Use exact displayed header, 1–25 rows per batch. Import replaces included day/dimension snapshots; backlink imports create records and exports cover one filtered page. Review formula escaping, invalid rows, rollback and duplicate detection. Select 1–31 days; sync current and equal preceding periods separately. Incremental mode overlaps last stored date; disable to backfill gaps. Missing rows are not zero; compare coverage before interpreting changes. CTR, impression-weighted position, brand substring, language from page path and ≥100 impressions / <2% CTR flags are derived. No visitor language or authority inference.

Organic count is a separate UTC aggregate, never joined to search queries. Owner or Leads Reports page plus `leads.reports` and `leads.view_all`; apply employee and case visibility, exclude QA, expired, archived, manual and chat records. Require matching provider and organic preference tags. Verify retained consented samples and exclusions manually. No details copied, inferred conversions or causal attribution.

### Limits and manual acceptance

24 sync attempts/provider/UTC day (local cap), 60-second reservation, 30-second success cooldown, 15-minute successful request deduplication, 429 waits at least an hour; no automatic retry. Reauthorize after network I/O. Six seconds and 2 MiB per response. Check timeout, 403/429, disconnect during request, empty, truncated and stale results against provider dashboards only after explicit authorization. Check production property ownership and actual OAuth behavior separately. No account access or automated verification performed here.

Free-tier planning estimate, not measured capacity: at most 48 jobs/day, up to 120 HTTP requests including token exchanges across both providers. 600 snapshots or 8 MiB serialized payload per provider (both channels combined), about 16 MiB total excluding indexes, row overhead, WAL, revisions and audits. 500 rows/snapshot, 100 selected detail entries per capture, 10,000 metrics and 200 details per view, ~2 MB payload budget. Retention 7–180 days (90 default); expired cache hidden on read, pruned on successful writes/settings changes, not scheduled erasure. Research revisions persist separately (16 KiB per record, no automatic history purge). Check remaining database, transfer and function allowances before enabling; reduce retention or stay disconnected rather than increase spend. Manual acceptance pending. **Stop before M02.14.**

## M02.12 · Search & SEO · local proposal, 29 December 2026

No release, migration or acceptance implied. Review migration 175 (`D:/welmity/supabase/migrations/20261229020000_search_workspace.sql`) only after reconciling 171–174, guarded database identity, permissions and migration order. Without 175 the desk reports unavailable. Verify public projections and API access before deploying. Keep the 15 English release paths, empty additional-language list, disabled IndexNow and all existing clinical/translation holds. No automatic provider requests from inspection.

**Operational boundaries**

- Use Employee Access → Search & SEO. Page reads are independent of the old SEO register. Custom actions cover metadata, bulk planning fields, research entry/import, inspection, regional briefs, delivery retry/suspension, aliases and inspection thresholds. Verify Owner assignment and denial for unassigned, password-change and QA sessions, including direct API calls, stale sessions and cross-page requests. Check audit and concurrent revision rejection. No new release or credential editor.
- Overview uses the union of fixed paths, valid public adapters, clinical inventory and managed records (including removed sources). Published means a verified search projection, not every reachable legacy URL. Eligibility, build/host authorization, queue state, HTTP acknowledgment and actual provider indexing are different. Check sitemap and robots on each host manually. Confirm console ownership separately; HTML token presence does not establish verification. History starts at 175, retains 500 results, shows latest 50; queue shows first 250. Check 204 no-change vs 200/202, failures, cooldown, lease and suspension without enabling delivery. Retry only wakes an already enabled, authorized due queue. Resume remains a separate Owner operation.
- Review original and overridden HTML, title suffix, truncation, social cards, saved versions, automatic fallback after source change, catalogue/CMS failure and sitemap/JSON-LD parity. Only self canonicals. Keep private planning terms out of public copy. Compare links and graph with rendered pages and external validators. Local property rules, exact duplicate matches, topic recommendations, navigation and related-reference checks are not exhaustive crawls. Dates may be unknown. Research prompts derive from M02.4; no inferred demand. Exercise quoted CSV, invalid rows, landing assignments, duplicate intent warnings and request limits.
- Compare language summaries (saved source references only) with selected-language field/digest checks, enabled languages, public view and Translation Desk. Regional briefs never publish. Review 135 fixed equivalents, RTL, accessibility, mobile layouts and clinical expiry/withdrawal. Search template dependency changes can invalidate saved source revisions. Earlier bundled counts are not current live acceptance.
- Exercise 307/308 aliases on canonical origin only, GET/HEAD, query removal, duplicate paths, protected namespaces, chains, malformed paths and suspended aliases. For a slug change, retire the old fixed single-segment path through reviewed registration, reconcile delivery history, then register its alias to a released self-canonical path. No automatic slug changes. Dynamic redirects require a future reviewed adapter. Future modules follow `D:/welmity/SEO.md` PublicAdapter, publication revision, graph, SQL and withdrawal requirements; registration alone cannot release them.
- Resource estimate (not measured): no additional jobs or paid integrations. One request-scoped public metadata projection per eligible render under React caching, one lookup per matching alias request, additional source and register reads on desk requests. Allow for cache misses, projection outages and large catalogues. Records plus append-only revisions (16 KiB JSON ceiling each), existing audit and bounded delivery history. Measure pool occupancy, request latency, payloads and history growth before release. Review capacity before scaling the in-memory register lists. No automated QA was run.

Scope: M02.2 host/headers/redirects, M02.3 automatic metadata and sitemap, M02.4 research, M02.5 public content, resources and worldwide enquiries, M02.6 languages/performance/clinical controls, M02.7 verification and optional continuous notifications. M02.8 requires separate release and activation decisions. No providers or offers are opened by this work.

## M02.9 · current state

M02.8 accepted. Corporate indexing active for 15 URLs on deployment `6b32a6e65eedae736708cb68`. Owner confirms both sitemap submissions and homepage indexing requests. Do not repeat submissions or change the indexing switch for IndexNow. §3 supersedes older notification plans. The earlier suspended-release checklist and manifest below are historical, not instructions to redeploy.

## M02.8B–C · historical Owner configuration checklist

28 December 2026: Owner authorized the scoped commit, push and automatic Netlify production build with both search switches off. Rollback deployment: `6b3287bc26c9a7c3fe45d071`. Manual acceptance and separate indexing authorization remain pending.

- [ ] Verify target, TLS, platform context, existing EMS/AMITY settings and remote public sources per §1. Require an `sb_publishable_` key, not a legacy JWT. Verify complete CMS keys/values and range responses before release. Keep both search switches absent/off everywhere. Save the known suspended deploy ID. Check automatic branch deployment before any push.
- [x] Google Search Console and Bing Webmaster Tools connected, confirmed by Owner. Retain existing verification records; §1 steps 3–4 are reference only.
- [ ] Inspect the authorized build and deployed responses, then record Owner acceptance. No SQL required.
- [ ] Only after separate indexing approval: production Builds `WELMITY_SEARCH_INDEXING=enabled`, fresh deployment, verify §2 then submit the canonical sitemap to Google and Bing. Do not enable IndexNow.
- [ ] Optional IndexNow: separate approvals required, see §3. No Vault entry.
- [ ] Suspension: stop any installed transport, remove both switches, rebuild/redeploy or restore the known suspended deploy; recheck §5. No EMS rollback or DNS change.

## Manual production acceptance · Owner only

Record deploy ID, date, device/browser, result and redacted evidence per item. Unchecked is not passed. Use only authorized synthetic enquiries and accounts; no patient data or unintended messaging. Stop on privacy, access or consent failures.

- [ ] Suspended deployment: review the 15 candidates in `publicPaths`, contact, guides, footer/legal links and not-found pages. Confirm premium styling, images, India destination, no exposed market targeting or unsupported medical claims. Check mobile menu, focus, keyboard, zoom, overflow, contrast and slow loading. Review rendering classification and Netlify consumption, not just page appearance.
- [ ] Under `/knowledge/` open `understand-written-estimates`, `prepare-for-specialist-review`, `second-opinion-checklist` and `continuity-of-care`. Enter synthetic values, toggle, reset, print/PDF on mobile and desktop, reload; verify no worksheet entries in storage, network, URLs or metadata. Verify disclosures and sources.
- [ ] Check AMITY enabled/disabled, delayed loading, open/close, navigation, tab return, refresh, consent and conversation restoration without leakage to a different session. Check multiple regions including outside former lists, Other, non-Latin names, international numbers, language, relationship, email and callback. Reject invalid data and missing consent; confirm one correct EMS receipt and no duplicate on retry.
- [ ] Check EMS login, MFA, session expiry, Owner and delegated access, inbox, mail, WhatsApp, AMITY and CMS flows without external sends. Direct anonymous API/portal requests must not reveal protected records even if robots rules are ignored. Check public HTML, JSON-LD, image, sitemap and logs for sensitive data.
- [ ] Verify §1–2 header/HTML matrix, HTTPS apex and slash redirects, canonical and query handling, social previews including a legible 1200×630 PNG, mobile navigation, crawler groups and sitemap. Suspended: noindex and zero URLs; key and unsigned worker inaccessible. Preview: deny crawling. Unreleased locales 404, English document lang/dir, no hreflang. Before future locales test reciprocal alternates, RTL, English return and request costs.
- [ ] After separately authorized activation repeat §2. Confirm publication changes and withdrawal on an approved public fixture only; never fabricate evidence. Pending, emergency, provider, pricing, package, private and unknown paths must not enter discovery. Record exceptions and explicit sign-off before submissions.

## 1. Verify while suspended

1. Confirm Netlify primary domain `www.welmity.com`, valid HTTPS and apex alias `welmity.com`. Check apex-to-www permanent redirects on public paths without loops. Keep API/auth hosts and callbacks intact. Production only: Netlify site `02f41e9e-497c-4e0f-ab58-09821a4368ea`, `NODE_ENV=production`, `NETLIFY=true`, `CONTEXT=production`, genuine `DEPLOY_ID` and `SITE_ID`. Do not spoof platform variables. Keep `WELMITY_SEARCH_INDEXING` and `WELMITY_INDEXNOW` unset/off. Never set generated `WELMITY_SEARCH_BUILD`, `WELMITY_OUTBOUND_BUILD`, `WELMITY_SEARCH_SOURCES` or `WELMITY_CLINICAL_TEMPLATES` manually.
2. Confirm existing production build and function settings `WELMITY_USE_REMOTE_CATALOG=true`, `WELMITY_USE_REMOTE_CMS=true`, `NEXT_PUBLIC_SUPABASE_URL=https://gokdkwtgudroxvkmibmn.supabase.co`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable only). Check public read policy, complete Content-Range and sort order. Never use a privileged key. Preserve existing admin and AMITY settings. Verify site and database identity independently before access.
3. In [Google Search Console](https://search.google.com/search-console) add **Domain** `welmity.com` (no scheme or www). Owner adds Google's exact TXT value at the authoritative DNS apex (`@` or blank), alongside existing records; wait for propagation, Verify and retain it. This covers hosts and schemes; filter reporting to canonical HTTPS www. Optional URL-prefix property `https://www.welmity.com/`: choose HTML tag and set production-only `WELMITY_GOOGLE_VERIFICATION` to the content value only. Does not verify a Domain property.
4. In [Bing Webmaster Tools](https://www.bing.com/webmasters/) import the verified Google property if offered and Owner accepts sharing permissions. No app OAuth. Otherwise add `https://www.welmity.com/` and use Bing's exact DNS CNAME instructions or production-only `WELMITY_BING_VERIFICATION` for the `msvalidate.01` content value. Use only dashboard-issued values. No extra DNS for IndexNow. For HTML verification use Netlify build and function scopes, redeploy suspended and inspect initial homepage head before Verify. Keep ownership records. No subscription, analytics tag or EMS dashboard required.
5. Before release inspect Netlify bot protection, authentication walls, custom headers, static `_headers` rules and CDN redirects. Do not bypass private authentication. Confirm no conflicting noindex on eligible production after activation; check verification tags are not streamed outside head. Verify Netlify support for `proxy.ts`, current event handlers, deploy-time template files, source hashing and request-scoped dynamic rendering. Confirm mobile/RTL, keyboard, print, AMITY restoration and consent, worldwide enquiries, EMS isolation, social image and source references. Never submit a preview or private URL for inspection.

## 2. Progressive release

- Suspended: qualifying production still allows discovery crawlers to see noindex; empty sitemap. Preview: crawl denied, noindex and empty sitemap. Check actual response headers and HTML separately. Robots is not authorization; a blocked URL may still appear by reference. Private APIs, EMS, portals, patient tools and unreleased provider/price routes stay excluded. Never attach patient information to URLs.
- Review the 15 current fixed/destination candidates against `publicPaths` and any overrides. Confirm corporate copy does not contain unapproved clinical claims. No need to clear all clinical reviews to enable corporate discovery. Reconcile `docs/WELMITY_CLINICAL_REVIEW.md` (12 local treatments, 97 specialities, 6 articles) with the authorized published projection separately. Keep emergency pages excluded. Only add matching genuine signed evidence and independent verified publication flags/legacy sets per `SEO.md`. Rebuild for source evidence. No date fabrication; no automatic translations. Changed revisions withdraw eligibility.
- **Only after explicit indexing authorization** set `WELMITY_SEARCH_INDEXING=enabled` for Netlify production builds only and perform a new authorized production build/deploy. Leave IndexNow off initially. Inspect `/robots.txt`, `/sitemap.xml`, `/`, `/services`, `/destinations/india`, a pending guide, invalid slug, private and alternate hosts. Check 200/self-canonical, title, social metadata, visible matching JSON-LD, no duplicate URLs, correct noindex/404 and no private records. Compare actual sitemap with eligible list. Check new reviewed locale pairs only when available. Require complete remote inventory, not local preview. Inspect redirects and recheck a withdrawal.
- Only after those checks submit `https://www.welmity.com/sitemap.xml` once in both Sitemaps dashboards (avoid duplicates after import). Use URL Inspection on representative canonical public pages, compare fetched vs indexed and selected canonical, diagnose blocks, redirects, duplicates, server errors and exclusions. Request recrawl sparingly after fixes, not per record. Never use Google's restricted Indexing API. No notification guarantees crawling or inclusion.

## 3. M02.14C.1B IndexNow — manual release gates, disabled

**Preflight.** After Owner release approval confirm repository main, project `gokdkwtgudroxvkmibmn`, owner postgres:5432, system ID `7709920285411005668`, 177 migrations through `20261229040000`, private schema, trigger, grant and RLS integrity. Do not reapply 171 or introduce 178. Confirm existing restricted runtime pooler 6543 and TLS, no elevated credential or new grant. Confirm delivery disabled, no live lease, unexpected history, pending external paths or unresolved cooldown. Never clear the ledger. Verify free invocation, compute, bandwidth, build, database connection, storage and egress headroom first. No paid changes.

**M02.9A — 2026-12-28, read-only snapshot.** Linked primary PostgreSQL 17.12 matched the above identity and all 170 local versions. Database, private schema and both RLS sources owned by postgres; no conflicting publication triggers, legacy IndexNow objects or API role schema usage observed. Runtime has USAGE without CREATE or inherited roles. Native functions present; 12 published cards, zero blank-field failures. Recheck before consolidated release, including Data API exposed schemas and pooler identity. Stop and re-review if migration order changes.

**Migration 171 SHA-256** (UTF-8): Windows CRLF `FB9C93CC5BF7366879D0C4EE4F0C5FA335BF212E5309522FE211A59DADA7497D`; canonical LF `C63E8F84364B731D34FF16D1AB666475AB1257356F6B1A1BCE0771D77A5A1318`. Verify release bytes before application.

**Cost gate.** `17 */6 * * *` UTC (00:17, 06:17, 12:17, 18:17): 124 ticks per 31 days. Switch off: no scheduled network or DB work. Configured: one canonical key GET before claim per eligible wake, another before each provider POST. Budget ~248 Netlify invocations for idle recovery if GET is dynamic, plus publication/deploy events, active checks, source reads and delivery. One existing restricted pool per warm runtime, up to two connections each; monitor concurrency. No new scheduler.

**Build prerequisites.** Preserve `WELMITY_SEARCH_INDEXING=enabled`, production context and `SITE_ID=02f41e9e-497c-4e0f-ab58-09821a4368ea`. Verify derived `WELMITY_SEARCH_BUILD=active` and `WELMITY_OUTBOUND_BUILD` matching the published deploy ID; never force these in previews. No DNS, Vault or database scheduler changes.

**Release and activation (separate approvals).**

1. Preserve remote CMS/catalogue, public Supabase projection settings, restricted DB settings and `WELMITY_ADMIN_ORIGIN=https://www.welmity.com`. Confirm maintenance off. Set only production `WELMITY_INDEXNOW_KEY` (independent random 32 lowercase hex public verification text) and `WELMITY_INDEXNOW=enabled`. Do not create a signing secret. Keep database delivery OFF throughout deployment.
2. Publish the authorized main build once. Next config prepares a private Node graph from the existing resolver with identical public/clinical template hashes, isolated per-wake reads and a main-only deploy ID. The production deploy manifest records `search-publication` with `deploy_succeeded` and `search-recovery` with `17 */6 * * *`, both on Node 24. No anonymous delivery handler. The retired POST returns 404, the preview deploy rejects the key endpoint, `/indexnow.txt` returns 200 with the exact public key and `X-Welmity-Release=6b337fdb75c248ab4b8269ba`, and the sitemap contains exactly 15 English URLs.
3. After those checks, the guarded owner transaction enabled exactly one existing `search_delivery` row. The first provider execution remains pending through the published schedule or the authorized Netlify UI Run now action; scheduled functions cannot be invoked through a public URL. Do not send URLs manually. Inspect actual history, acknowledged fingerprints, pending, cooldown and lease in EMS. No Google or sitemap changes.

**Operation.** Authorized EMS saves use the transaction-local enqueue hint and best-effort post-commit `after`. Netlify verifies deploy events; recovery requires published production context. All call the same dispatcher, not an HTTP wake. It checks the canonical key and immutable release ID before claim and again before POST. Only queue claims supply paths. Keep the nonce, increasing timestamp, 60-second lease, generation checks, daily reconciliation and 100-path claim cap. No unchanged POST; only fixed release paths may leave the application. Preserve treatment card triggers: review the baseline after bulk restores or bypass, since the sweep cannot repair bypassed triggers. Never attach patient or draft tables. Direct SQL and missed callbacks rely on recovery.

**Timeout.** Allow 27 seconds from handler entry, including EMS work, with a 10-second settlement reserve and 3-second platform margin. No claim on insufficient initial budget. A claimed source or send deferral records 0 and follows normal backoff. A lost settlement relies on lease expiry; do not force a retry. Prepared paths alone are not proof of transmission.

**Monitoring.** Owner only: `SELECT enabled,due,failures,outcome,expires,reconcile_at,to_timestamp(last_signal/1000.0) AS last_wake FROM welmity_admin.search_delivery;` and `SELECT count(*) FROM welmity_admin.search_paths WHERE pending IS NOT NULL;`. Inspect missed six-hour wakes in Netlify. Outcomes: 200 received, 202 key validation pending (check Bing), 204 internal unchanged, 0 transport/source/expired lease. Delivery is not proof of indexing. A lost acknowledgement can repeat. Transient 408/429/5xx and transport failures use exponential hourly delays and the longer Retry-After (seconds or HTTP date). Expired leases back off from expiry. Retry on the first eligible event or scheduled tick after due, not an hourly timer. Permanent failures, five failures or delays over a year pause delivery. Correct cause first. Owner may reset `failures=0,reconcile_at=now()` after due; preserve sent fingerprints and provider cooldown. Infinite due requires explicit review of the original wait before resetting. No forced resubmission.

**Suspend only IndexNow.** Owner: `UPDATE welmity_admin.search_delivery SET enabled=false;`. Allow the 60-second lease and any in-flight request to settle. Unset the Functions switch and redeploy only when authorized. Do not clear the ledger, alter EMS or suspend organic indexing. On resumption an expired lease counts as an unsuccessful attempt.

**Manual acceptance pending.** Verify project guards, grants and denied table access, disabled state, key and signature, replay/old build/preview rejection, correct first seed, rollback, draft/no-op silence, publish/edit/rename/withdraw/delete, missed events, concurrent changes before and during HTTP, lease expiry, source outage, 429 cooldown, pause/resume and unchanged sitemap, private and clinical exclusions. Use isolated authorized fixtures for negative cases, never real patient data or fabricated medical approvals. Confirm resource usage and no secret logging.

## 4. M02.10 — Clinical Editorial (local, acceptance pending)

**Installation order.** Keep the existing public pages and clinical publication gates intact. At the separately authorized consolidated release, repeat §3 preflight, install unchanged 171 first, verify disabled delivery and its recorded migration version, then review `D:\welmity\supabase\migrations\20261228060000_clinical_editorial.sql` (172). Require the same project, system ID, primary postgres:5432 and 171 exact predecessors ending 20261228050000. Inspect the current definitions and ACLs of `employee_grants_v1` and `search_claim` before and after the guarded transformations. Stop on drift. Check trigger order, locks, private schema isolation, RLS, append-only history, anonymous projection and evidence registry access. Install 172 before releasing dependent routes. No new service, secret, cron or indexing switch. Recheck DB storage, egress and function budgets including dynamic clinical routes. Do not roll back to legacy pages after a withdrawal; retain the managed-page suppression gate.

**Register.** Website Management → Clinical Editorial (`/admin/workspaces/website?page=clinical-editorial`). Owner grants individual employees Full, Custom or No Access through Employee Access. No implicit CMS, doctor, treatment or document rights. Review the 12 local treatment keys against published catalogue fields; distinguish matches, differences, remote-only and missing records. Check 97 bundled specialities and 6 bundled knowledge articles against private versions. These families do not have separate remote CMS rows. Review body text against the legacy page, including bespoke checklists: the managed edition replaces rather than appends legacy copy. Never treat a directory entry or old register digest as approval. Emergency and critical care remain emergency-only. Future categories need a reviewed source adapter, route, safety rules, SQL constraint and search integration.

**Evidence.** Assign active EMS identities; verify authorship, publication consent, credentials, speciality, scope, conflicts and named HTTPS references. No patient information. Submit, then the assigned clinician starts review, requests corrections or approves. Owner verifies the signed revision-specific evidence in Document Management against its current ready registry UUID and file SHA-256. Verify authenticity independently; a matching file hash alone does not establish competence. An appropriately qualified Owner may act as reviewer and publisher. Approval records the actual UTC day and requires future expiry; publication separately confirms genuine original publication date. Expiry is exclusive from 00:00 UTC. A material edit, reassignment or source/evidence change requires renewed review. Reconcile replaces the draft from source; compare history first. Use emergency suspension with a reason for disputed evidence; reopening never restores sign-off.

**Search.** Managed publications are readable independently of search release. English clinical paths under the three registered clinical prefixes are admitted to the indexing pipeline only after `publicationEntity()` and `resolveSearch()` confirm a current, published, verified, non-expired exact revision. Approval, evidence, reviewer qualification, references, disclosure and genuine publication date remain mandatory and are never inferred by search. `releasedLocales=[]` keeps additional language editions unpublished. Expiry suppresses public detail and SEO at read time; acknowledged withdrawals are reconciled on subsequent sweeps, not necessarily at midnight. No submissions for unverified or unreleased details. Keep the public view and triggers installed during suspension. Never bypass triggers or truncate the source/registry tables; check managed projections after any restoration.

The Owner selects an authorized non-confidential signed attestation already stored in Document Management. Only the local SHA-256 is submitted. Exactly one ready registry match is required; the server binds its UUID privately. Do not upload confidential credentials, patient data or restricted evidence into the non-confidential document pilot.

**Manual acceptance before sign-off**

- Confirm Owner, staff Full/Custom/None, page restrictions, QA exclusion, revocation, direct API denial and no generic save bypass. Confirm existing EMS, CMS and document workflows still operate.
- Reconcile totals and changed/missing sources; inspect mobile/keyboard layout, pagination, category filters, bulk atomicity, stale versions, history, preview and corrections.
- With authorized evidence only, check wrong reviewer, wrong hash, changed document, clinical vs presentation edits, expiry, archive, suspension and reopening; verify audit and no private data in public output.
- Inspect eligible and withheld HTML, disclaimers, emergency and restricted guidance, links, canonicals, JSON-LD and sitemap. Confirm that only genuinely published English clinical editions enter the pipeline, that additional languages and private families remain excluded, and that withdrawals/expiry are removed. Check outages, retries, disabled-period backfill and deduplicated withdrawals with §3 controls.

### M02.14E.1 — Bulk Clinical Review and Publication Workspace

The Clinical Editorial workspace supports bounded selection of individual records, filtered records, speciality groups or the complete English register. Bulk actions are staged and never replace per-page governance:

1. **Review selected readiness** shows each saved revision and its requirements. Choose a category group or filtered subset for each specialist. Assign team (keep valid authors), fill only missing scope, disclosure and applicable named HTTPS references, and handle exceptions individually. Submit completed drafts; assigned reviewers begin review. Confirm only checked rows. Readiness refreshes after each save.
2. **Evidence binding** is Owner-only and accepts only the SHA-256 of one current ready Document Management record. The declaration manifest must contain an exact `path|revision` line for every selected record. It does not attest competence, credentials or references.
3. Compare the signed file manually with the exact displayed lines and check competence and consent before binding. EMS checks a digest of the sorted manifest against current revisions and a separate file digest against the registry; it cannot authenticate signatures. **Approval** requires review and approval permissions and the signed-in assigned reviewer. Set a future UTC expiry and override exceptions individually.
4. **Publication** requires each record to be independently current and approved, and requires a genuine original publication date per record. Every mutation writes its own clinical history snapshot and audit event; the existing source/evidence invalidation triggers remain authoritative.

Bulk category and assignment selection may cover the bounded 130-record register. No migration is required: the existing clinical register, append-only history, ready-document registry, row locks, permissions and publication trigger provide the persistence and delivery queue behavior. Approved publications continue to enter the existing sitemap/SEO/IndexNow pipeline; unpublished, expired, withdrawn, private and additional-language records remain excluded.

## M02 commit manifest · suspended production release

Base `defb9c3b617e325d8b030d354410753a45251e75`. Each literal path below is relative to `D:\welmity`. **Partial file only:** in `docs/WELMITY_MASTER_PLAN.md` include just the `### M02 — Website & SEO` hunk, not the opening EMS changes. No blanket staging. Exclude `scripts/qa/whatsapp-acceptance.mjs`, `scripts/test-email-workspace.mjs`, `scripts/test-whatsapp-staff-read.mjs`, migrations, environments, credentials, diagnostics, generated build output and all unlisted paths. Inspect the proposed diff again before any authorized commit. SQL here is documentation only.

```text
.gitignore
AGENTS.md
SEO.md
WELMITY_DIRECTORY_COPY.md
docs/WELMITY_MASTER_PLAN.md
docs/WELMITY_CLINICAL_REVIEW.md
docs/WELMITY_INDEXNOW_PROPOSAL.sql
docs/WELMITY_SEARCH_RELEASE.md
docs/WELMITY_SEO_GROWTH_STRATEGY.md
netlify.toml
next.config.mjs
netlify/functions/search-publication.ts
scripts/clinical-register.mjs
scripts/clinical-templates.mjs
scripts/search-sources.mjs
src/proxy.ts
src/app/[lang]/[[...parts]]/page.tsx
src/app/about/page.tsx
src/app/api/search-publication/route.ts
src/app/contact/page.tsx
src/app/destinations/[slug]/page.tsx
src/app/destinations/page.tsx
src/app/faq/page.tsx
src/app/how-it-works/page.tsx
src/app/indexnow.txt/route.ts
src/app/knowledge/[slug]/page.tsx
src/app/knowledge/page.tsx
src/app/layout.tsx
src/app/our-approach/page.tsx
src/app/page.tsx
src/app/partners/page.tsx
src/app/robots.ts
src/app/second-opinion/page.tsx
src/app/services/page.tsx
src/app/share-image/route.tsx
src/app/sitemap.ts
src/app/specialities/[slug]/page.tsx
src/app/travel-support/page.tsx
src/app/treatments/[slug]/page.tsx
src/app/treatments/page.tsx
src/app/why-india/page.tsx
src/components/amity-live-enquiry.tsx
src/components/amity-public-launcher.tsx
src/components/editorial.tsx
src/components/guide-detail.tsx
src/components/guide-sources.tsx
src/components/home-motion.css
src/components/patient-sheet.css
src/components/patient-sheet.tsx
src/components/photograph.tsx
src/components/premium-home.tsx
src/components/reading.tsx
src/components/search-graph.tsx
src/components/signature.css
src/components/site-chrome.tsx
src/components/welmity-concierge.tsx
src/lib/amity-live.ts
src/lib/amity-status.ts
src/lib/care-links.ts
src/lib/catalog-server.ts
src/lib/cms-fields.ts
src/lib/cms-server.ts
src/lib/knowledge.ts
src/lib/locales.ts
src/lib/server/editorial.ts
src/lib/server/indexnow-config.ts
src/lib/server/indexnow.ts
src/lib/server/revision.mjs
src/lib/server/search-config.mjs
src/lib/server/search-entities.ts
src/lib/server/search-policy.ts
src/lib/server/translations.ts
src/lib/website-intake.ts
src/lib/website-request.ts
```

## 4. Owner monitoring and outreach

- Weekly: compare sitemap eligible count with Google Page indexing filtered by sitemap and Bing Site Explorer/URL Inspection. Investigate unexpected changes, indexing reasons and crawl errors. Review Search Console Core Web Vitals mobile/desktop groups (LCP, INP, CLS); insufficient data is not a pass.
- Monthly: compare equal 28-day windows, country, device and landing page. Record impressions, clicks, CTR and non-brand queries excluding WELMITY and spelling variants; query totals may be partial. Compare Bing Search Performance separately. Track referring domains in Bing Backlinks and Google Links, and cited URLs/citations in Bing AI Performance where available; not all engines report citations. Never infer AI traffic from citations alone.
- Count deduplicated, coordinator-qualified patient enquiries in EMS using agreed qualification criteria. For supported website forms use existing allowlisted `utm_medium=organic` with `utm_source=google` or `bing` when present, not as proof. Unlabelled search visits and callback origins may be unknown. Report qualified / attributed enquiries as a qualification rate, not visitor conversion. No patient-level joins, search terms, records, phone, identifiers, free text or contact exports to analytics. Suppress small sensitive breakdowns.
- After separate outreach approval recheck free terms, duplicates and eligibility in `docs/WELMITY_SEO_GROWTH_STRATEGY.md`. Use `WELMITY_DIRECTORY_COPY.md` and corporate contacts. First Medova Global Network (free review), then MedicalTourism.Review (travel agency, never hospital), then LinkedIn basic company profile. Google Business Profile only if actually eligible for in-person service. After clinical review propose the worksheet or handover checklist to editorial prospects only if free, relevant and disclosed. Record date, moderation, destination and actual link attributes. No paid placement, fabricated endorsement, compulsory reciprocal links or patient helplines.

## 5. M02.11 — Translations (unreleased)

**M02.11A remains incomplete.** Field counts describe registered fields only. For each of ar, fr, bn, ru, es, pt, sw, hi and ur: 15 drafts, 0 accepted. SiteShell, directory, callback controls and CMS slots are wired locally. The shared shell acceptance hold blocks all 135 editions. The other 14 routes retain individual component gaps in translation-source.ts. Generic article previews do not demonstrate parity. No new migration; 171–173 remain pending.

Manual checks before removing the shared hold:

- Check English and all nine language previews on desktop and mobile. Verify focus, Escape, drawer, skip link, announcements, disclosure and ten policies. Check RTL, long labels and printing. Preview omits live chat and submissions; separately check AMITY and callback attribution on an authorized target.
- Confirm published siblings only, English fallback markers, safe fragments, preference without redirects and withdrawal/expiry suppression. Check language switching from English separately; its existing development picker does not establish public parity.
- Change CMS text and verify stale translations disappear, outdated drafts reopen with fresh defaults, and history remains available. Check JSON round trips, incompatible revisions and UTF-8 limits (240 KiB import, 256 KiB write request). Recheck release fingerprints after shared template changes.
- Check directory search, filters, empty state, India links and accessibility. Require complete adapters, distinct genuine reviews and separate release authorization before publication. No M02.12 work.

Manual checks: compare each English route against every locale at mobile and desktop widths; check keyboard access, RTL and mixed-direction text, print, country/code search and empty states. Confirm all ten preferred languages persist through intake and EMS; retain historic Telugu and Other. Verify missing fields, stale CMS and unresolved components block individual and bulk publication and search. An assigned competent Owner may attest and approve a distinct translator’s nonclinical submission in one action. Reject that shortcut for clinical sources; require original clinical evidence and sign-off. No draft is an approval.

Repeat target, runtime role, existing grant function, RLS, migration ledger and resource preflight. Only after explicit authorization install 171, verify disabled delivery, then 172, then `20261228070000_multilingual_publication.sql` (173). Confirm guarded function replacements, path checks, generated URL, trigger ownership, cursor, projection access and no anonymous private access. No activation, employee grants or approval seeded.

1. Verify Website Management → Translations Owner, full/custom/no access, revocation, direct API denial, audit, concurrent edits and atomic mixed-eligibility rejection. Check draft JSON and glossary validation, history and stale versions.
2. Reconcile 15 × 9 condensed drafts against entire live English pages, CMS and interactive services. Do not approve summaries as complete equivalents. Finish directories, tools, form variants, accessibility, terms and language-specific safety review first. Check worldwide contact, phone/email errors, consent, disabled callbacks, Arabic/Urdu direction, mobile keyboards and preference across equivalent routes.
3. Assign distinct translator and language reviewer. Require actual linguistic review, original qualified reviewer sign-off on clinical editions, approval, then authorized enablement and publication. Confirm source edits, expiry, evidence revocation, suspension, language disablement and withdrawal remove public availability. Re-enable only after rechecking all previously published editions.
4. Verify current 15 English sitemap URLs only. Separately authorize search locales after equivalence, canonical host, reciprocal alternates, x-default, structured data, social previews, links, load and provider budgets pass. Test queue suppression, withdrawal, disabled-period recovery and reconciliation. Disable affected languages or withdraw individual editions to roll back; retain history.

## 6. Suspension and rollback

For IndexNow alone use §3; leave organic indexing active. Only for separately authorized global suspension, stop delivery first, unset `WELMITY_SEARCH_INDEXING`, rebuild and deploy suspended or restore a known suspended artifact. Verify global noindex, empty sitemap, disabled key/worker and private auth. Preserve ownership and ledger. Withdraw unsafe content at source immediately; use removal tools for urgent public exposures, not robots alone. Do not revert EMS or drop tables as a search rollback.

## M02.11B — December 29, 2026 · local only, not accepted

All 15 fixed paths are routed to draft views for ar/fr/bn/ru/es/pt/sw/hi/ur. **0/135 accepted.** A rendered control is not evidence of translated copy, functional equivalence or approval. Do not enable a language, relax the global shell or individual component holds, apply migrations, expand the 15 English sitemap URLs, enable IndexNow or start M02.12 on this basis.

| Scope | Local rendering | Outstanding before review |
|---|---|---|
| Home, About, Our Approach, Why India | Premium home and shared views, CMS, directory, milestones, estimates | Full text, cards, references, dynamic data and controls; leadership material stays development-only |
| Contact, Services, Partners, FAQ | Department selection, service forms, proposal and searchable questions | Complete bank, labels, form feedback and EMS acceptance |
| How It Works, Second Opinion, Travel Support | Reading, checklist, requests, travel builder | Step details, options, summaries, validation, print/download and recovery content |
| Treatments, Knowledge, India | Directory/catalogue, reading index, four worksheet types, destination planning | Current clinical data, complete translations, related guides, managed-resource suppression and print acceptance |
| Destinations | Existing shared directory | Shell, cross-links, fallback and full manual acceptance |

The `international-4` source binds an English display inventory and dynamic lists to each revision. Maintain the inventory alongside JSX, option lists, CMS and data dependencies; it is not an automatic proof of exhaustive coverage. Check for over-included shared fields, missing computed labels and English leakage. Blank entries and unchanged long copy count as missing. Preview can display English fallbacks, does not load the live catalogue/clinical projection, and must never be used as a public evidence source. Reconcile earlier drafts against revision history. Check request, import, storage and response limits with full RTL and Indic copies before release.

Manual acceptance, per locale and path:

1. Compare every English section, source, safety notice, card, image alternative, CTA and keyboard control; test small screens, Arabic/Urdu direction, phone fields, numbers, currencies and mixed-script input.
2. Confirm equivalent-only switching on desktop and mobile, persisted choice without redirects, safe fragments, English indicators, withdrawal/expiry and no stale translations. Check canonical, reciprocal alternates, robots and sitemap separately.
3. Exercise localized searches and reset/empty states; milestones, estimates, travel selections, opinion checklist and all four worksheets. Print one sheet at a time and verify no form or private data is transmitted.
4. With authorized isolated data, verify preferred language independently of interface language, department, service and canonical path, consent, errors, retries, duplicates, unavailability, confirmation and EMS routing. Legacy chat/callback transport carries preferred language, not independent interface attribution. Confirm AMITY history, greeting, English reply disclosure, medical escalation and privacy. No live intake or activity from preview.
5. Reconcile source drift, roles, assignment, actual translator submission, distinct competent reviewer and clinical evidence/sign-off where required. No generated approval. Obtain Owner acceptance, capacity and separate release authorization. Migrations 171–173 remain local and unapplied; no 174 prepared.
## M02.11D — 2026-12-29 · local only; supersedes M02.11B status

- Fixed English eligibility remains 15 URLs. No locale search release, IndexNow activation, public language switch or automated approval. All shared and page holds remain. Bundled register: 69,732/69,732, not live evidence. Largest bundled copy 83,195 bytes; verify request, storage and history limits with real authorized revisions.
- After separate authorization, review pending 171–173 unchanged, then proposal 174 (`20261229010000_callback_interface_language.sql`) before deploying code that selects or inserts the new column. None applied here. Preserve null for unknown historical interface language; never infer it from preferred language. Verify grants, legacy retries, consent, contact/AMITY flags, retention and EMS read-only display. Receipt comparison remains based on original intake fields, not interface metadata.
- Reopen changed sources; compare history, never inherit approval. Review authoritative CMS overrides and remote guide fields independently of defaults. Exercise stale, missing, expired, revoked and malformed clinical rows, resource links, catalogue changes and withdrawal in both preview and live projections. Confirm translated drafts against signed original credits, references and correction links. Desk preview intentionally disables real interactions, live AMITY, rate requests and callback submission. Check links, keyboard, RTL, printable worksheets and downloads manually in isolation.
- AMITY uses local topic aliases, selected-edition strings and a multilingual safety vocabulary. Test mixed scripts, urgent phrases, refusals, clarifications, contact declines and restoration. Not open-ended multilingual conversation, triage, diagnosis or automatic translation. Names, source credits, prior messages and unsupported text can remain English. Review completeness and false positives/negatives with qualified speakers and clinicians.
- Require independent linguistic review, appropriate qualified clinical review, shared navigation/footer acceptance, Owner manual acceptance and separate publication and search authorization. No migration execution, automated acceptance or M02.12 authorized.
