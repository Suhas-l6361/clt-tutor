# Package the OpenCV reader for Lambda (Linux wheels). Does not touch CRM-Files.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$py = Join-Path $PSScriptRoot '..\crm_files\lib\omr_opencv.py'
Copy-Item $py (Join-Path $PSScriptRoot 'omr_opencv.py') -Force
if (Test-Path vendor) { Remove-Item vendor -Recurse -Force }
New-Item -ItemType Directory -Path vendor | Out-Null
python -m pip install --upgrade opencv-python-headless numpy `
  --platform manylinux2014_x86_64 `
  --implementation cp `
  --python-version 3.11 `
  --only-binary=:all: `
  --target vendor
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'Packaged. Deploy with: npx serverless deploy'
