$ErrorActionPreference = 'Stop'
$s = Read-Host 'Paste Welmity session pooler owner URI (hidden)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
try {
    $env:WELMITY_DIAGNOSTIC_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    node scripts/diagnose-admin.mjs
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Item Env:WELMITY_DIAGNOSTIC_URL -ErrorAction SilentlyContinue
}
