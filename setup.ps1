$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Run-Npm([string[]]$Params) {
  & npm.cmd @Params
  if ($LASTEXITCODE -ne 0) { throw "npm command failed. Check the preceding error." }
}
$nodeVersion = & node --version
if ($LASTEXITCODE -ne 0 -or [int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 22) { throw 'Install Node.js 22 or newer first.' }
Run-Npm @('install','--save-exact','next','react','react-dom','@supabase/supabase-js')
Run-Npm @('install','--save-dev','--save-exact','typescript','@types/node','@types/react','@types/react-dom','supabase')
if (-not (Test-Path '.env.local')) {
@'
NEXT_PUBLIC_SUPABASE_URL=https://hyiematckkvrnayearhm.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_nSjKx8lKJL-j3wnuSU3vkg_WdfEzAh5
'@ | Set-Content -Encoding ascii '.env.local'
}
if (-not (Test-Path 'supabase')) {
  & npx.cmd supabase init
  if ($LASTEXITCODE -ne 0) { throw 'Supabase init failed.' }
}
& npm.cmd run typecheck
if ($LASTEXITCODE -ne 0) { throw 'Type check failed.' }
Write-Host 'Local foundation prepared. No hosted migrations were run.'
Write-Host 'Run npx supabase login, then npx supabase link --project-ref hyiematckkvrnayearhm, then npm run dev.'
