# WELMITY | Public website refinement and gated test workspace

## Scope
This is an incremental patch for the deployed Welmity Next.js project in `D:\welmity`, based on the previously delivered Premium website and the current GitHub source. Preserve the original project, including `.env.local`, `package.json`, lockfile, `.git`, `netlify.toml`, `supabase`, and `resources`. No new npm packages are needed. Keep the original brand resources in their existing private location.

### Implemented
- New dark navy/mint corporate homepage hero using approved artwork; revised layout and typography hierarchy, subtle reduced-motion-aware decoration, direct quick-access cards and searchable treatment guides.
- Site-wide desktop mega menus, compact mobile navigation, keyboard Escape and outside-click closure, public preview label, consistent footer. The floating assistance control is removed to avoid obscuring content; assistance remains accessible in the navigation and footer.
- India is the only treatment destination; no internal acquisition markets or private DPR data are published. Directory publication still requires verified providers. All previous pages and calculators are retained.
- A new `/portals/test` route is disabled by default, with a link from `/portals`. When explicitly enabled it supports dedicated pre-provisioned Supabase test accounts, not open registration. It uses a nonpersistent browser session and stores only a fixed dummy workflow category and generated record metadata; no health information, free-text input, document upload or payment.
- Proposed SQL for public catalog (12 editorial guides; no fictitious doctors/hospitals) and separate synthetic test workspace. Row-level security and least-privilege grants are included. The test table limits access to the owning user and accounts with administrator-set `app_metadata.welmity_preview = true`. No actual clinical or commercial workflows are enabled.

## Apply locally
1. Back up any independent edits to the files in the ZIP. Extract the ZIP directly into `D:\welmity` and replace the matching source files. No env file is included or read by the patch.
2. Stop the dev server if it is running, then in PowerShell run:
   ```powershell
   cd D:\welmity
   npm run typecheck
   npm run build
   npm run dev
   ```
3. Open `http://localhost:3000`, `/treatments`, `/hospitals`, `/doctors`, `/plan`, `/portals`, `/portals/test`. Test both desktop and mobile menus, Escape and click outside, treatment search, and planner navigation. The test workspace should say it is disabled.
4. Review the updated pages before pushing. No live deployment or hosted change has been made by this patch.

## Database approval checkpoint (do not push until approved)
As of the read-only connector check, Welmity project `gokdkwtgudroxvkmibmn` was healthy and had only `public.todos` and migration `20261215131350`. Before proceeding, review the files `docs/proposed-public-catalog.sql` and `docs/proposed-test-workspace.sql`. No SQL from this patch has been applied to the hosted project. Existing migrations remain unchanged. If you already created either migration, inspect its content rather than creating a duplicate.

```powershell
npx supabase migration list --remote
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\prepare-public-catalog.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\prepare-test-workspace.ps1
npx supabase db push --dry-run --remote
```

Scripts generate local files only. Review target project and migration preview, then obtain explicit approval before running any actual hosted push. The public catalog can be activated independently of the test workspace by setting the server-only environment variable `WELMITY_USE_REMOTE_CATALOG=true` in `.env.local` and later in Netlify. Do not enable before the catalog migration and row/policy checks succeed. `/dev/catalog` is intended for local development only. Keep the test workspace disabled until its migration, administrator-approved test accounts, and positive/negative access checks are complete. A later approved step must create two dummy accounts and set `app_metadata.welmity_preview` to boolean `true` using authorized server-side admin tooling. Do not store service role credentials in the source tree or frontend.

### Required test plan before account activation
- Verify RLS, privileges, published guide count, and empty provider directory. Test anonymous published content read and anonymous write denial.
- Verify the test table denies anonymous reads/writes and denies a normal authenticated account without the approved app metadata. Use two approved dummy accounts: each sees only its own records; attempts to insert another owner, unsupported workflow, update, or delete are rejected. Verify that disabling the app flag hides the route's sign-in UI; note that the flag is not an API access control, so revoke tester roles/tokens separately when ending tests.
- Verify the test session is not persisted after reload and the screen clears on sign-out. Test failures and expired sessions. Restrict test-account issuance and delete dummy accounts/records after testing with approval.
- Production patient/hospital/referral/admin authorization, consent, privacy and compliance review, secure uploads, retention, abuse protection, operational case management, and payment remain separate workstreams. Do not collect real patient information using this patch. The privacy/legal texts are still drafts.

## GitHub / Netlify after review
The existing `netlify.toml` and adapter are unchanged. Only push approved source after checking it, as main automatically deploys. Stage narrowly and scan before commit:
```powershell
git add -- src/app/layout.tsx src/app/luxe.css src/app/portals/page.tsx src/app/portals/test/page.tsx src/components/premium-home.tsx src/components/site-chrome.tsx src/components/test-workspace.tsx
git --no-pager diff --cached --name-only
git --no-pager grep --cached -l -I -E 'sb_secret_|postgres(ql)?://|SUPABASE_SERVICE_ROLE_KEY|BEGIN [A-Z ]*PRIVATE KEY'
```
No new deps, paid APIs, hosted database changes, or direct GitHub pushes were performed. Review and approve the push; do not commit env values, confidential resources or the internal DPR. Migrations must be reviewed and staged individually when approved. Netlify preview remains publicly accessible; noindex is not access control. The official fonts are CSS-declared; font files have not been bundled. Stock photography retrieval failed; local approved artwork and design illustration remain in place. No external image requests are introduced.

## Validation performed
TypeScript transpilation syntax checks and a mocked static initial-render/link check passed for the combined prior package and patch. Chromium layout checks on desktop and mobile widths tested static initial renders. These do not exercise real Next.js hydration, the real Supabase network/auth path, or the Netlify build. Run the actual local typecheck and production build before publishing.
