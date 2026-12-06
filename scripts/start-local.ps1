$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
npm --prefix customer_web ci
if ($LASTEXITCODE -ne 0) { throw 'Customer website install failed.' }
npm --prefix customer_web run build
if ($LASTEXITCODE -ne 0) { throw 'Customer website build failed.' }
npm --prefix server ci
if ($LASTEXITCODE -ne 0) { throw 'Server install failed.' }
npm --prefix server run build
if ($LASTEXITCODE -ne 0) { throw 'Server build failed.' }
$env:DEV_CORS='true'
node server/lib/index.js
