# WELMITY · M02 release and Owner checklist (not authorization)

Scope: M02.2 host/headers/redirects, M02.3 automatic metadata and sitemap, M02.4 research, M02.5 public content, resources and worldwide enquiries, M02.6 languages/performance/clinical controls, M02.7 verification and optional continuous notifications. M02.8 requires separate release and activation decisions. No providers or offers are opened by this work.

## M02.8B–C · Owner configuration checklist

28 December 2026: Owner authorized the scoped commit, push and automatic Netlify production build with both search switches off. Rollback deployment: `6b3287bc26c9a7c3fe45d071`. Manual acceptance and separate indexing authorization remain pending.

- [ ] Verify target, TLS, platform context, existing EMS/AMITY settings and remote public sources per §1. Require an `sb_publishable_` key, not a legacy JWT. Verify complete CMS keys/values and range responses before release. Keep both search switches absent/off everywhere. Save the known suspended deploy ID. Check automatic branch deployment before any push.
- [x] Google Search Console and Bing Webmaster Tools connected, confirmed by Owner. Retain existing verification records; §1 steps 3–4 are reference only.
- [ ] Inspect the authorized build and deployed responses, then record Owner acceptance. No SQL required.
- [ ] Only after separate indexing approval: production Builds `WELMITY_SEARCH_INDEXING=enabled`, fresh deployment, verify §2 then submit the canonical sitemap to Google and Bing. Do not enable IndexNow.
- [ ] Optional, blocked: only after §3 clearance, approved migration and separate authorization, configure independent production Functions key, signing secret and matching Vault value, deploy with `WELMITY_INDEXNOW=enabled`, verify then seed. Otherwise leave all three unset.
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

## 3. Optional IndexNow — further approval required

**HOLD · no numbered migration.** The following is a future runbook, not instructions to execute now. Static inspection across 170 local migrations found public guides (20261215155332), private schema/runtime (20261215164246) and public CMS (20261215173314); no competing search ledger identified. This is not a live schema comparison. Before promotion:

- Verify applied history, database identity, owner, pooler, `pg_cron`, `pg_net`, `supabase_vault`, `pgcrypto` and exact function signatures, trusted job owner and effective default grants. Check private schema is unexposed, RLS and denial for anonymous/client roles. Runtime can update delivery columns but not enable; limit arbitrary ledger mutation before promotion. Inspect Vault access without reading secrets. Never grant general Vault access to runtime.
- Only public paths and fingerprints belong in the ledger; no records in wakes. Treat queued headers as readable by database roles. Only a short-lived signature, nonce and timestamp travel, not the signing secret. Confirm one-time claim, replay rejection, deploy-ID matching, maintenance stop and no header logging. Verify published events and missed-event recovery on the installed adapter.
- Singleton locking, generation check and lease reduce duplicates, not exactly-once delivery. Scheduling failure now retains pending publication work, but trigger errors can still lose signals. Require recovery for unscheduled dirty state, concurrent edits, rollback, delayed fifth wake, stale lease, ambiguous acknowledgements, and consistent multi-page snapshots before enabling. Exclude draft-only and no-op statements from waking the worker; current statement triggers do not. Use only authoritative public projections and publication/expiry transitions in M03/M04, never private quotes.
- Distinguish five missed wakes from five failed deliveries. Budget full source reads, retries, minute polling during backoff and retained job history. Verify idle/exhausted cleanup and a bounded retention plan. No recurring Netlify timer; database polling during long waits still costs resources. Confirm Free headroom for database, CPU, egress and Netlify function usage independently. If unsafe, costly or too complex, keep off indefinitely.

Review `docs/WELMITY_INDEXNOW_PROPOSAL.sql` separately; not an applied migration. Confirm owner privileges, schema, RLS, `pg_cron`, `pg_net`, Vault, `extensions.hmac`, restricted runtime grants, quotas and no incremental charges. Check Netlify function timeouts, deploy event support, Supabase egress and canonical HTTPS host. No paid upgrades. If unavailable leave off; sitemap works independently. Operate only on the verified WELMITY project. Promote to a numbered migration only after review and authorization.

1. Retain guarded `WELMITY_ADMIN_DATABASE_URL`, existing CA if required (`WELMITY_ADMIN_DB_CA_B64`), `WELMITY_ADMIN_ORIGIN=https://www.welmity.com` and runtime `SITE_ID`. Maintenance blocks delivery. Keep these and all secrets server-only. Use a new random 64-character lowercase hex secret (32 random bytes) as production Functions `WELMITY_SEARCH_SIGNAL` and Vault secret `welmity_search_signal` verbatim. Never put it in SQL, URLs or logs. Generate an independent random 32-character hex `WELMITY_INDEXNOW_KEY` for ownership; it is served publicly as UTF-8 at `/indexnow.txt` via explicit keyLocation. Never reuse credentials.
2. After active production acceptance and separate approval set production Functions `WELMITY_INDEXNOW=enabled`, deploy and verify the key endpoint exactly matches, with no redirect; invalid signatures and noncanonical hosts must fail. Confirm deployment events target the current build. Then the authorized database owner enables and seeds in one transaction: `begin; update welmity_admin.search_delivery set enabled=true; select welmity_admin.search_queue(null); commit;`. Keep disabled elsewhere. First seed submits eligible inventory only. A deployment signal received while disabled does not seed it.
3. A public CMS/guide statement or published production deployment marks work dirty. A temporary minute job signs one-time wakes and removes itself when idle or exhausted. At most 100 URLs per request, one batch per wake; no row data or user URL input. Old and new paths are compared against the last acknowledged state. Short-lived changes coalesce. Material revisions are based on public projection and tracked source files, not deploy time. Retain historical public prefixes. Delivery can repeat after an ambiguous transport failure. Check current inventory size before expanding; snapshot and singleton JSON ledger are for current scale, not unbounded feeds. Before 50,000 sitemap entries or 50 MB split and paginate; move to incremental delivery before function limits.
4. Authorized operator checks only `select enabled,dirty,due,attempts,failures,outcome from welmity_admin.search_delivery;` and job health. 200 received; 202 pending validation, check Bing IndexNow reports; 204 internal no-op; 0 transport/source issue. 408/429/5xx use delayed exponential retry and Retry-After. Permanent error, excessive wait or five failed wakes/deliveries pause. Check 403 key, 422 host, HTTP and cron errors. Fix first; respect provider delays including waits over a day. To resume or recover a missed deployment signal, owner resets `attempts=0, failures=0` on the singleton then calls `select welmity_admin.search_queue(null);` without clearing sent history. Never replay a whole inventory blindly. Confirm automatic schedule removal. No recurring Netlify schedule.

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

## 5. Suspension and rollback

Owner disables transport first if installed: `update welmity_admin.search_delivery set enabled=false,lease=null,wake_id=null;` and confirm the temporary job stops. Allow in-flight work to settle. Unset `WELMITY_INDEXNOW` and `WELMITY_SEARCH_INDEXING`, rebuild and deploy suspended or restore a known suspended artifact. Never assume environment edits change an existing build. Verify global noindex, empty sitemap, disabled key/worker and private auth. Preserve ownership and ledger. Withdraw unsafe content at source immediately; use removal tools for urgent public exposures, not robots alone. Recheck coverage; deindexing is not instant. Do not revert EMS or drop tables as a search rollback.