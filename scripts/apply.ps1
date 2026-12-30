<#
.SYNOPSIS
  Reset D:\mozbuild\engine về sạch, copy src/ đè lên, và áp lần lượt các patch trong patches/.
.EXAMPLE
  scripts\apply.ps1
  scripts\apply.ps1 -WhatIf
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$Engine = 'D:\mozbuild\engine',
    [string]$UpstreamFile = ''
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $UpstreamFile) {
    $UpstreamFile = Join-Path $repoRoot 'upstream.json'
}
$gitDir = Join-Path $Engine '.git'
if (-not (Test-Path $gitDir)) {
    throw "Không thấy git repo tại $Engine — hãy chạy scripts\fetch.ps1 trước."
}
if (-not (Test-Path $UpstreamFile)) {
    throw "Không tìm thấy $UpstreamFile"
}

$upstream = Get-Content -Raw -Encoding UTF8 $UpstreamFile | ConvertFrom-Json
$ref = [string]$upstream.ref
if (-not $ref) {
    throw "upstream.json thiếu trường 'ref'."
}

if ($PSCmdlet.ShouldProcess($Engine, "git reset --hard $ref & git clean -fdx -e obj-*")) {
    Write-Host "[apply.ps1] Reset $Engine về $ref ..."
    & git -C $Engine reset --hard $ref
    if ($LASTEXITCODE -ne 0) { throw "git reset --hard $ref thất bại" }

    & git -C $Engine clean -fdx -e "obj-*"
    if ($LASTEXITCODE -ne 0) { throw "git clean thất bại" }
}

$srcDir = Join-Path $repoRoot 'src'
if (Test-Path $srcDir) {
    $srcFiles = Get-ChildItem -Path $srcDir -File -Recurse
    if ($srcFiles.Count -gt 0) {
        if ($PSCmdlet.ShouldProcess($Engine, "Copy $($srcFiles.Count) file từ src/")) {
            Write-Host "[apply.ps1] Copy $($srcFiles.Count) file từ src/ sang $Engine ..."
            foreach ($file in $srcFiles) {
                $rel = $file.FullName.Substring($srcDir.Length).TrimStart('\', '/')
                $dest = Join-Path $Engine $rel
                $destParent = Split-Path -Parent $dest
                if (-not (Test-Path $destParent)) {
                    New-Item -ItemType Directory -Force $destParent | Out-Null
                }
                Copy-Item -Path $file.FullName -Destination $dest -Force
            }
        }
    } else {
        Write-Host "[apply.ps1] src/ rỗng, bỏ qua bước copy."
    }
} else {
    Write-Host "[apply.ps1] Chưa có thư mục src/, bỏ qua bước copy."
}

# Binary bên thứ ba (không nằm trong git): kiểm SHA256 rồi chép vào cây Firefox
# để moz.build đóng gói (FINAL_TARGET_FILES). Thiếu file thì dừng, vì build sẽ hỏng.
$thirdParty = @(
    @{ Src = 'third_party\aria2\aria2c.exe'; Sums = 'third_party\aria2\SHA256SUMS'; Dest = 'browser\components\minedownloads\third_party\aria2c.exe' },
    @{ Src = 'third_party\yt-dlp\yt-dlp.exe'; Sums = 'third_party\yt-dlp\SHA2-256SUMS'; Dest = 'browser\components\minedownloads\third_party\yt-dlp.exe' }
)
foreach ($tp in $thirdParty) {
    $src = Join-Path $repoRoot $tp.Src
    if (-not (Test-Path $src)) {
        throw "[apply.ps1] DỪNG: thiếu $($tp.Src). Xem $($tp.Sums) và VERSION cùng thư mục để tải lại."
    }
    $name = Split-Path $src -Leaf
    $expected = (Get-Content (Join-Path $repoRoot $tp.Sums) | Where-Object { $_ -match "\s\*?$([regex]::Escape($name))$" } | Select-Object -First 1) -split '\s+' | Select-Object -First 1
    $actual = (Get-FileHash -Algorithm SHA256 $src).Hash.ToLower()
    if (-not $expected -or $actual -ne $expected.ToLower()) {
        throw "[apply.ps1] DỪNG: SHA256 của $($tp.Src) không khớp $($tp.Sums) ($actual)."
    }
    $dest = Join-Path $Engine $tp.Dest
    if ($PSCmdlet.ShouldProcess($dest, "Copy $($tp.Src)")) {
        New-Item -ItemType Directory -Force -Path (Split-Path $dest -Parent) | Out-Null
        Copy-Item -Path $src -Destination $dest -Force
        Write-Host "[apply.ps1] Chép $($tp.Src) (SHA256 khớp)."
    }
}

# Chuỗi tiếng Việt của MineBrowser nằm cạnh bản dịch của Mozilla (fetch.ps1).
$l10nVi = Join-Path (Split-Path -Parent $Engine) 'l10n\vi'
if (-not (Test-Path $l10nVi)) {
    throw "[apply.ps1] Không thấy $l10nVi — hãy chạy scripts\fetch.ps1 trước."
}
if ($PSCmdlet.ShouldProcess($l10nVi, 'Copy l10n\vi')) {
    Copy-Item (Join-Path $repoRoot 'l10n\vi\browser\*') (Join-Path $l10nVi 'browser\browser') -Recurse -Force
    Write-Host "[apply.ps1] Chép chuỗi tiếng Việt."
}

$patchesDir = Join-Path $repoRoot 'patches'
$appliedCount = 0
if (Test-Path $patchesDir) {
    $patches = Get-ChildItem -Path $patchesDir -Filter '*.patch' -File | Sort-Object Name
    foreach ($patch in $patches) {
        if ($PSCmdlet.ShouldProcess($Engine, "git apply --3way $($patch.Name)")) {
            Write-Host "[apply.ps1] Áp patch: $($patch.Name)"
            & git -C $Engine apply --3way $patch.FullName
            if ($LASTEXITCODE -ne 0) {
                throw "[apply.ps1] DỪNG: Patch '$($patch.Name)' áp thất bại (exit code $LASTEXITCODE). Kiểm tra xung đột trong $Engine."
            }
            $appliedCount++
        }
    }
} else {
    Write-Host "[apply.ps1] Chưa có thư mục patches/, bỏ qua bước áp patch."
}

if (-not $WhatIfPreference) {
    Write-Host "[apply.ps1] Hoàn tất. Đã áp $appliedCount patch."
}
