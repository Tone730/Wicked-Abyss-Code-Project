# Build Wicked AI locally by default. Publishing is a separate, explicit action.
#
#   pnpm release                         build locally; never push or publish
#   pnpm release -- -SkipBuild           use an existing local installer
#   pnpm release -- -Publish -ConfirmDistributionRights
#                                        publish the exact approved main-branch commit/tag
#   pnpm release -- -Publish -ConfirmDistributionRights -IncludeModel
#                                        explicitly include separately stored model parts
#
# Publishing requires a clean main branch, an existing matching Git tag/release,
# and authenticated GitHub CLI. This script never stages or commits user changes.

param(
  [switch]$SkipBuild,
  [switch]$Publish,
  [switch]$ConfirmDistributionRights,
  [switch]$IncludeModel,
  [switch]$NoModel,
  [string]$Version = ''
)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Step($text) { Write-Host "== $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host $text -ForegroundColor Red; exit 1 }
function Run($log, [scriptblock]$block) {
  & $block *> $log
  return $LASTEXITCODE
}

if ($IncludeModel -and $NoModel) { Fail 'Use either -IncludeModel or -NoModel, not both.' }
if ($Publish -and -not $ConfirmDistributionRights) {
  Fail 'Before publishing, confirm written permission covers the modified Wicked AI code, branding, and redistribution by passing -ConfirmDistributionRights.'
}

if (-not $Version) {
  $Version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
}
if ($Version -notmatch '^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$') { Fail 'Version must be a valid semantic version.' }

$tag = "v$Version"
$setup = Join-Path $root "release\Wicked AI-Setup-$Version.exe"
$parts = Join-Path $env:LOCALAPPDATA 'Wicked AI\model-parts'
$legacyParts = Join-Path $env:LOCALAPPDATA 'AbyssCode\model-parts'
if (-not (Test-Path $parts) -and (Test-Path $legacyParts)) { $parts = $legacyParts }
$joiner = Join-Path $root 'unir-modelo.ps1'

Step 'Checking repository state'
$dirty = @(git status --porcelain=v1 2>$null)
if ($LASTEXITCODE -ne 0) { Fail 'Could not read Git status.' }
if ($dirty.Count -gt 0) {
  $dirty | ForEach-Object { Write-Host $_ }
  Fail 'Commit and review your changes manually first. This script never stages or commits files.'
}
$branch = (git branch --show-current).Trim()
$head = (git rev-parse HEAD).Trim()
if (-not $head) { Fail 'Could not determine the current Git commit.' }

if ($Publish) {
  if ($branch -ne 'main') { Fail 'Public publishing is allowed only from main after an approved merge.' }
  $tagCommit = (git rev-list -n 1 $tag 2>$null).Trim()
  if ($LASTEXITCODE -ne 0 -or -not $tagCommit -or $tagCommit -ne $head) {
    Fail "Local tag $tag must exist and point exactly to HEAD ($($head.Substring(0, 7)))."
  }
}

if (-not $SkipBuild) {
  Step "Building $tag from $($head.Substring(0, 7))"
  $buildInfo = Join-Path $root 'resources\build.json'
  $stamp = @{ version = $Version; commit = $head; built = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json
  [System.IO.File]::WriteAllText($buildInfo, $stamp, (New-Object System.Text.UTF8Encoding $false))
  $log = Join-Path $env:TEMP "wicked-ai-build-$Version.log"
  $code = Run $log { pnpm dist }
  if ($code -ne 0) {
    Get-Content $log -Tail 25
    Fail "Build failed. Log: $log"
  }
  if (-not (Test-Path $setup)) { Fail "Installer was not created: $setup" }
}

if (-not (Test-Path $setup)) { Fail "Installer is missing: $setup" }
$localHash = (Get-FileHash $setup -Algorithm SHA256).Hash
Write-Host "Local installer: $setup"
Write-Host "SHA-256: $localHash"

if (-not $Publish) {
  Write-Host 'Local build complete. No Git push, GitHub release, or model upload was performed.' -ForegroundColor Green
  Write-Host 'To publish, first merge and tag the approved commit on main, then explicitly pass -Publish.'
  exit 0
}

Step "Verifying GitHub release $tag"
$releaseLog = Join-Path $env:TEMP 'wicked-ai-release-view.log'
$releaseCheck = Run $releaseLog { gh release view $tag }
if ($releaseCheck -ne 0) {
  Get-Content $releaseLog -Tail 15
  Fail "GitHub release $tag does not exist or GitHub CLI is not authenticated."
}

Step 'Pushing approved main commit'
$push = Run (Join-Path $env:TEMP 'wicked-ai-push.log') { git push origin main }
if ($push -ne 0) {
  Get-Content (Join-Path $env:TEMP 'wicked-ai-push.log') -Tail 15
  Fail 'Git push failed.'
}

$assets = @($setup)
if ($IncludeModel) {
  if (-not (Test-Path $parts)) { Fail 'Model parts were requested, but no model-parts directory exists.' }
  $modelParts = @(Get-ChildItem $parts -Filter '*.part*' -File | ForEach-Object { $_.FullName })
  if ($modelParts.Count -eq 0) { Fail 'Model parts were requested, but no model part files were found.' }
  $assets += $modelParts
  if (Test-Path $joiner) { $assets += $joiner }
}

Step "Uploading approved assets to release $tag"
$uploadLog = Join-Path $env:TEMP 'wicked-ai-upload.log'
$upload = Run $uploadLog { gh release upload $tag @assets --clobber }
if ($upload -ne 0) {
  Get-Content $uploadLog -Tail 15
  Fail "Upload to release $tag failed."
}

Step 'Verifying downloaded installer'
$check = Join-Path $env:TEMP "wicked-ai-release-check-$Version"
Remove-Item $check -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $check | Out-Null
$downloadLog = Join-Path $env:TEMP 'wicked-ai-download.log'
$download = Run $downloadLog { gh release download $tag -p "Wicked AI-Setup-$Version.exe" -D $check }
if ($download -ne 0) {
  Get-Content $downloadLog -Tail 15
  Fail 'Could not download the published installer for verification.'
}
$remoteFile = Join-Path $check "Wicked AI-Setup-$Version.exe"
if (-not (Test-Path $remoteFile)) { Fail 'The downloaded installer is missing.' }
$remoteHash = (Get-FileHash $remoteFile -Algorithm SHA256).Hash
if ($localHash -ne $remoteHash) { Fail 'The published installer does not match the local build.' }

$listed = (gh release view $tag --json assets | ConvertFrom-Json).assets
Write-Host ''
Write-Host "Release $tag verified (commit $($head.Substring(0, 7)))" -ForegroundColor Green
foreach ($asset in $listed) {
  '{0,-40} {1,14:N0}  {2}' -f $asset.name, $asset.size, $asset.updatedAt
}
