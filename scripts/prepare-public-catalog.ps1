# Run from D:\welmity. Creates a local migration ONLY. Does not push or deploy.
$ErrorActionPreference = 'Stop'
if (!(Test-Path 'package.json') -or !(Test-Path 'supabase')) { throw 'Run from the Welmity project root.' }
if (!(Test-Path 'docs/proposed-public-catalog.sql')) { throw 'SQL proposal missing.' }
$existing = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_public_catalog.sql' -ErrorAction SilentlyContinue)
if ($existing.Count -gt 0) { throw 'A public-catalog migration already exists. Review it rather than creating a duplicate.' }
npx supabase migration new welmity_public_catalog
if ($LASTEXITCODE -ne 0) { throw 'Supabase CLI failed. No SQL applied.' }
$new = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_public_catalog.sql')
if ($new.Count -ne 1) { throw 'Unexpected migration file count. Inspect manually.' }
Copy-Item 'docs/proposed-public-catalog.sql' $new[0].FullName
Write-Host ('Prepared local migration: ' + $new[0].Name)
Write-Host 'No remote changes. Run npx supabase db push --dry-run --remote and review before an actual push.'
