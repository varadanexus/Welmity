# Run only in D:\welmity. Generates migration file locally; never pushes.
$ErrorActionPreference = 'Stop'
if (!(Test-Path 'package.json') -or !(Test-Path 'supabase')) { throw 'Run from the Welmity project root.' }
if (!(Test-Path 'docs/proposed-test-workspace.sql')) { throw 'SQL proposal missing.' }
$existing = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_test_workspace.sql' -ErrorAction SilentlyContinue)
if ($existing.Count -gt 0) { throw 'A test workspace migration already exists. Review it rather than creating a duplicate.' }
npx supabase migration new welmity_test_workspace
if ($LASTEXITCODE -ne 0) { throw 'Supabase CLI failed. No SQL applied.' }
$new = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_test_workspace.sql')
if ($new.Count -ne 1) { throw 'Unexpected migration file count. Inspect manually.' }
Copy-Item 'docs/proposed-test-workspace.sql' $new[0].FullName
Write-Host ('Prepared local migration: ' + $new[0].Name)
Write-Host 'No remote changes. Run npx supabase db push --dry-run --remote and review before an actual push.'
