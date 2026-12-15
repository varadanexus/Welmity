# WELMITY — premium public website update

**Scope:** public-facing local review; treatment destination India only; patients from all countries welcome, subject to individual eligibility and service availability. No internal market strategy or DPR is included in this package. The website is not yet authorized for live patient intake or production deployment.

## Install into the existing project
1. In VS Code stop `npm run dev` with Ctrl+C. Back up your independently edited `src` and `public` files (or commit those changes locally after reviewing for secrets).
2. Extract this ZIP into `D:\welmity`, merging its `src`, `public`, `docs` and `scripts` folders. Replace only files included in the archive. Do not delete existing Supabase migrations, `.env.local`, `.git`, `resources`, `package.json`, lockfile, or the existing `/dev/connection` route.
3. Run `npm run typecheck` then `npm run dev`. Use the port printed in the terminal. No new dependencies are needed for this update; it assumes your existing Phase 1 Next.js installation.
4. Visit `/`, `/treatments`, `/destinations/india`, `/hospitals`, `/doctors`, `/plan`, `/cost-planner`, `/packages`, `/knowledge`, `/partners`, `/portals`, `/dev/connection`, and `/dev/catalog`.
5. If the official favicon is not already installed, copy `resources/favicon.ico` to `src/app/favicon.ico`. Do not copy the entire resources folder to public. Montserrat and Inter are the prescribed fonts; the existing system font fallback is used unless available. No external photo/font requests or new paid dependencies are required.

## Proposed hosted database changes — separate approval required
This package includes `docs/proposed-public-catalog.sql` for the existing Welmity project `gokdkwtgudroxvkmibmn`. It creates exactly two public content tables: `welmity_care_guides` and `welmity_providers`. It seeds 12 editorial care guides, but no hospital or doctor profiles. Explicit grants and RLS restrict anonymous and authenticated visitors to reading published content. Provider publication requires an explicit verified-at date. Publishing is an authorized administrative action through the Supabase dashboard; a timestamp is not itself proof of independent due diligence. No existing table, storage bucket, auth configuration, user record or migration is changed. No patient information is collected. Do not execute the SQL through the dashboard, as that would bypass the intended versioned migration workflow.

Prepare the local migration and preview only:

```powershell
cd D:\welmity
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\prepare-public-catalog.ps1
npx supabase migration list --remote
npx supabase db push --dry-run --remote
```

Check that the target is Welmity, project `gokdkwtgudroxvkmibmn`, and that only the new public-catalog migration is pending. Stop if any other migration is pending or a different project is shown. Send the dry-run for explicit approval before actual database push. After approved migration is successfully applied, manually add `WELMITY_USE_REMOTE_CATALOG=true` to your existing `.env.local` (do not paste secrets into chat); restart Next.js. The development-only `/dev/catalog` should show Supabase and 12 guides, zero providers. Published providers will appear automatically after approved real profiles are inserted. The remote catalog intentionally fails closed if it cannot be read, rather than serving previously unpublished content. Before activation, treatment pages use the bundled editorial copy; provider pages distinguish unavailability from empty published results. Directory content is fetched with the existing publishable key; no privileged key is required.

## GitHub workflow
Dedicated repository only: `https://github.com/varadanexus/Welmity.git` (`main`). Do not change the EMS repository. Before any commit or push, verify `git remote -v` and `git status --short`. Ensure `.env.local`, `.env` and other secret/config credential files, `node_modules/`, `.next/`, `supabase/.temp/`, `.claude/` and confidential source documents are excluded. Do not stage the confidential DPR or the original corporate resources wholesale. Stage only reviewed website source files, approved migration files and relevant technical documentation. No push without explicit review/approval. No AWS, hosting or subscriptions have been provisioned.

## Validation and limits
The package preserves the 45 public routes and adds a development-only public-catalog diagnostic. Tests performed in an isolated environment: syntax transpilation, initial static-render/link scan, and responsive static Chromium rendering. Full Next.js build, client interactions, Supabase migration execution and authenticated/authorized workflows need local verification. Static preview is not a live Next.js build. There are no confirmed providers, outcome guarantees, live enquiry channels, payments, or production portal access. The portal screens are previews, not authenticated workspaces. All package fees are illustrative and require commercial approval. No patient records, personal contact information, marketing target countries, or confidential business assumptions are embedded.
