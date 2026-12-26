$ErrorActionPreference = 'Stop'
function Read-Private($label) {
    $s = Read-Host $label -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
try {
    $env:WELMITY_BOOTSTRAP_OWNER_URL = Read-Private 'Paste Welmity shared pooler owner URL (password included; hidden)'
    $env:WELMITY_BOOTSTRAP_NAME = Read-Host 'Owner display name'
    $env:WELMITY_BOOTSTRAP_EMAIL = Read-Host 'Owner email'
    $env:WELMITY_BOOTSTRAP_PASSWORD = Read-Private 'Create temporary password (8+ characters, uppercase, lowercase, number and special character; maximum 256 UTF-8 bytes; hidden)'
    node scripts/bootstrap-admin.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Bootstrap failed. Do not retry until diagnosed.' }
} finally {
    Remove-Item Env:WELMITY_BOOTSTRAP_OWNER_URL,Env:WELMITY_BOOTSTRAP_NAME,Env:WELMITY_BOOTSTRAP_EMAIL,Env:WELMITY_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
}
