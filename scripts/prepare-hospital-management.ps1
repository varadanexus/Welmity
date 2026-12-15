$ErrorActionPreference = 'Stop'
if (!(Test-Path 'package.json') -or !(Test-Path 'supabase')) { throw 'Run from the Welmity project root.' }
if (!(Test-Path 'docs/proposed-hospital-management.sql')) { throw 'SQL proposal missing.' }
$existing = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_hospital_management.sql' -ErrorAction SilentlyContinue)
if ($existing.Count -gt 0) { throw 'hospital management migration exists. Review it rather than creating a duplicate.' }
npx supabase migration new welmity_hospital_management
if ($LASTEXITCODE -ne 0) { throw 'Supabase CLI failed. No SQL applied.' }
$new = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_hospital_management.sql')
if ($new.Count -ne 1) { throw 'Unexpected migration file count. Inspect manually.' }
Copy-Item 'docs/proposed-hospital-management.sql' $new[0].FullName
Write-Host 'Prepared local hospital management migration. No remote changes. Run npx supabase db push --dry-run --remote.'
