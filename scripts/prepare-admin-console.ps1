$ErrorActionPreference = 'Stop'
if (!(Test-Path 'docs/proposed-admin-console.sql')) { throw 'Run from D:\welmity with the patch extracted.' }
if (@(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_admin_console.sql').Count -gt 0) { throw 'Migration already exists. Do not recreate.' }
npx supabase migration new welmity_admin_console
if ($LASTEXITCODE -ne 0) { throw 'Migration creation failed.' }
$f = @(Get-ChildItem 'supabase/migrations' -Filter '*_welmity_admin_console.sql')
if ($f.Count -ne 1) { throw 'Unexpected migration count.' }
Copy-Item 'docs/proposed-admin-console.sql' $f[0].FullName
Write-Host 'Prepared migration only. Review SQL and dry-run before applying.'
