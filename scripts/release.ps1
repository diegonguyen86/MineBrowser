<#
.SYNOPSIS
  Phát hành dist\MineBrowser-Setup-<phiên bản>.exe lên GitHub Releases.
.DESCRIPTION
  Trình duyệt đã cài sẽ thấy bản này trong vòng một ngày (MineUpdater.sys.mjs).
  Trước đó: tăng "minebrowser.version" trong firefox-branding.js, build, đóng gói,
  chạy scripts\installer.ps1, commit và push.
  Với -Prerelease, trình duyệt chưa thấy bản này cho tới khi chạy:
    gh release edit v<phiên bản> --prerelease=false --latest
.EXAMPLE
  scripts\release.ps1 -Notes docs\releases\153.8.0.2.md
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Notes,
    [switch]$Prerelease
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$prefs = Get-Content -Raw 'src\browser\branding\minebrowser\pref\firefox-branding.js'
$version = [regex]::Match($prefs, 'pref\("minebrowser\.version", "(\d+(?:\.\d+){3})"\)').Groups[1].Value
$setup = "dist\MineBrowser-Setup-$version.exe"
if (-not $version -or -not (Test-Path $setup)) { throw "[release] Không thấy $setup. Chạy scripts\installer.ps1 trước." }
if (-not (Test-Path $Notes)) { throw "[release] Không thấy $Notes." }
if (git status --porcelain) { throw '[release] Còn thay đổi chưa commit.' }
git fetch --quiet origin main
$commit = git rev-parse HEAD
if ($commit -ne (git rev-parse origin/main)) { throw '[release] HEAD khác origin/main: push trước đã.' }

# Trình duyệt chỉ cài tệp có đúng SHA256 mà GitHub công bố.
$local = (Get-FileHash $setup).Hash.ToLower()
$options = @('--target', $commit, '--title', "MineBrowser $version", '--notes-file', $Notes)
if ($Prerelease) { $options += '--prerelease' }
gh release create "v$version" $setup @options
if ($LASTEXITCODE -ne 0) { throw "[release] gh lỗi (exit $LASTEXITCODE)" }

$digest = gh release view "v$version" --json assets --jq '.assets[0].digest'
if ($digest -ne "sha256:$local") { throw "[release] SHA256 trên GitHub ($digest) khác tệp trong máy ($local)." }
Write-Host "[release] Xong v$version, SHA256 $local"
