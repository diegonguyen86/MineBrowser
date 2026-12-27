<#
.SYNOPSIS
  Xuất thay đổi từ D:\mozbuild\engine thành file patch trong patches/.
.EXAMPLE
  scripts\export.ps1 -Name 0100-downloads-intercept-hook -Paths toolkit/mozapps/downloads/HelperAppDlg.sys.mjs
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [string]$Name,

    [Parameter(Mandatory = $true)]
    [string[]]$Paths,

    [string]$Engine = 'D:\mozbuild\engine'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$gitDir = Join-Path $Engine '.git'
if (-not (Test-Path $gitDir)) {
    throw "Không thấy git repo tại $Engine"
}

$cleanName = $Name -replace '\.patch$', ''
if ($cleanName -notmatch '^[0-9]{4}-[a-zA-Z0-9._-]+$') {
    Write-Warning "[export.ps1] Tên patch '$cleanName' nên theo dạng NNNN-ten-ngan (ví dụ 0100-downloads-hook)."
}

foreach ($p in $Paths) {
    if ($p -match '\.(cpp|h|rs|idl|webidl)$') {
        throw "[export.ps1] CẤM xuất patch cho file lõi ($p) — vi phạm luật không biên dịch lõi."
    }
    $full = Join-Path $Engine $p
    if (-not (Test-Path $full)) {
        throw "[export.ps1] Không tìm thấy file trong ENGINE: $p"
    }
}

$patchesDir = Join-Path $repoRoot 'patches'
$outPath = Join-Path $patchesDir "$cleanName.patch"

$diffCheck = & git -C $Engine diff --stat -- @Paths
if ($LASTEXITCODE -ne 0) {
    throw "git diff thất bại (exit code $LASTEXITCODE)"
}
if (-not $diffCheck) {
    throw "[export.ps1] Không có thay đổi nào (git diff rỗng) cho: $($Paths -join ', ')"
}

if ($PSCmdlet.ShouldProcess($outPath, "Xuất patch từ $($Paths -join ', ')")) {
    if (-not (Test-Path $patchesDir)) {
        New-Item -ItemType Directory -Force $patchesDir | Out-Null
    }
    & git -C $Engine diff --binary --output="$outPath" -- @Paths
    if ($LASTEXITCODE -ne 0) {
        throw "git diff --output thất bại (exit code $LASTEXITCODE)"
    }
    $lines = (Get-Content $outPath).Count
    Write-Host "[export.ps1] Đã xuất $outPath ($lines dòng)"
}
