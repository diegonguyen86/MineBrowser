<#
.SYNOPSIS
  Biến bản đóng gói Firefox (mach package → dist\firefox) thành thư mục MineBrowser chạy được.

.DESCRIPTION
  1. Chép dist\firefox của engine sang REPO\dist\MineBrowser (thư mục dist\ đã gitignore).
  2. Chép aria2c.exe và yt-dlp.exe (kiểm SHA256) vào browser\ và giấy phép vào licenses\.
  3. rcedit: icon + thông tin phiên bản MineBrowser cho firefox.exe và private_browsing.exe.
  4. Tạo minebrowser.exe (bản sao của firefox.exe) cho shortcut. firefox.exe được giữ lại vì
     private_browsing.exe gọi cứng tên này (browser/app/pbproxy/pbproxy.cpp) — xem DECISIONS D-007.
  Không ký số (chưa có chứng chỉ — T4.3).

.EXAMPLE
  scripts\postprocess.ps1
  scripts\postprocess.ps1 -WhatIf
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$Source = 'D:\mozbuild\engine\obj-dev\dist\firefox',
    [string]$Out
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $Out) { $Out = Join-Path $repoRoot 'dist\MineBrowser' }
$branding = Join-Path $repoRoot 'src\browser\branding\minebrowser'
$rcedit = Join-Path $repoRoot 'tools\rcedit-x64.exe'

function Assert-Sha256([string]$Path, [string]$Expected) {
    $actual = (Get-FileHash -Algorithm SHA256 $Path).Hash.ToLower()
    if ($actual -ne $Expected.ToLower()) {
        throw "[postprocess] DỪNG: SHA256 của $Path không khớp ($actual)."
    }
}

function Get-ExpectedHash([string]$SumsFile, [string]$Name) {
    $line = Get-Content $SumsFile | Where-Object { $_ -match "\s\*?$([regex]::Escape($Name))$" } | Select-Object -First 1
    if (-not $line) { throw "[postprocess] Không có $Name trong $SumsFile" }
    return ($line -split '\s+')[0]
}

# --- kiểm tra đầu vào ---
if (-not (Test-Path (Join-Path $Source 'firefox.exe'))) {
    throw "[postprocess] Không thấy $Source\firefox.exe. Chạy 'scripts\mach.ps1 package' trước."
}
if (-not (Test-Path $rcedit)) { throw "[postprocess] Thiếu $rcedit (xem tools\RCEDIT-VERSION)." }
$rceditHash = [regex]::Match((Get-Content (Join-Path $repoRoot 'tools\RCEDIT-VERSION') -Raw), 'sha256 ([0-9a-f]{64})').Groups[1].Value
Assert-Sha256 $rcedit $rceditHash

$aria2Dir = Join-Path $repoRoot 'third_party\aria2'
$aria2 = Join-Path $aria2Dir 'aria2c.exe'
Assert-Sha256 $aria2 (Get-ExpectedHash (Join-Path $aria2Dir 'SHA256SUMS') 'aria2c.exe')
$ytdlpDir = Join-Path $repoRoot 'third_party\yt-dlp'
$ytdlp = Join-Path $ytdlpDir 'yt-dlp.exe'
Assert-Sha256 $ytdlp (Get-ExpectedHash (Join-Path $ytdlpDir 'SHA2-256SUMS') 'yt-dlp.exe')

$appIni = Get-Content (Join-Path $Source 'application.ini')
$version = (($appIni | Where-Object { $_ -like 'Version=*' }) -replace '^Version=', '').Trim()
if (-not $version) { throw "[postprocess] Không đọc được Version trong application.ini" }

# --- chép ---
$outFull = [IO.Path]::GetFullPath($Out)
if (-not $outFull.StartsWith([IO.Path]::GetFullPath((Join-Path $repoRoot 'dist')), [StringComparison]::OrdinalIgnoreCase)) {
    throw "[postprocess] -Out phải nằm trong $repoRoot\dist (để xoá an toàn)."
}
# Đang chạy từ thư mục này thì file bị khoá: xoá giữa chừng sẽ làm hỏng bản đang mở.
$running = Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -and $_.Path.StartsWith($outFull, [StringComparison]::OrdinalIgnoreCase)
}
if ($running) {
    throw "[postprocess] DỪNG: đang có $(($running | Select-Object -ExpandProperty Name -Unique) -join ', ') chạy từ $outFull. Đóng MineBrowser rồi chạy lại."
}
if ($PSCmdlet.ShouldProcess($outFull, "Tạo lại từ $Source")) {
    if (Test-Path $outFull) { Remove-Item -Recurse -Force $outFull }
    New-Item -ItemType Directory -Force -Path $outFull | Out-Null
    Copy-Item -Path (Join-Path $Source '*') -Destination $outFull -Recurse -Force
    Copy-Item $aria2 (Join-Path $outFull 'browser\aria2c.exe') -Force
    Copy-Item $ytdlp (Join-Path $outFull 'browser\yt-dlp.exe') -Force
    $lic = Join-Path $outFull 'licenses'
    New-Item -ItemType Directory -Force -Path $lic | Out-Null
    foreach ($f in 'COPYING', 'LICENSE.OpenSSL', 'AUTHORS', 'VERSION') {
        Copy-Item (Join-Path $aria2Dir $f) (Join-Path $lic "aria2-$f.txt") -Force
    }
    Copy-Item (Join-Path $ytdlpDir 'VERSION') (Join-Path $lic 'yt-dlp-VERSION.txt') -Force
    Copy-Item (Join-Path $ytdlpDir 'THIRD_PARTY_LICENSES.txt') (Join-Path $lic 'yt-dlp-THIRD_PARTY_LICENSES.txt') -Force
    Copy-Item (Join-Path $repoRoot 'LICENSE') (Join-Path $lic 'MineBrowser-LICENSE.txt') -Force
    Copy-Item (Join-Path $repoRoot 'THIRD_PARTY_NOTICES.md') $lic -Force
    Write-Host "[postprocess] Đã chép bản đóng gói $version + aria2c.exe + yt-dlp.exe vào $outFull"
}

# --- rcedit ---
$common = @(
    '--set-version-string', 'ProductName', 'MineBrowser',
    '--set-version-string', 'CompanyName', 'MineBrowser Project',
    '--set-version-string', 'LegalCopyright', 'MineBrowser Project. Based on Mozilla Firefox (MPL 2.0).',
    '--set-file-version', $version,
    '--set-product-version', $version
)
$targets = @(
    @{ Exe = 'firefox.exe'; Icon = 'firefox.ico'; Desc = 'MineBrowser' },
    @{ Exe = 'private_browsing.exe'; Icon = 'pbmode.ico'; Desc = 'MineBrowser Private Browsing' }
)
foreach ($t in $targets) {
    $exe = Join-Path $outFull $t.Exe
    if ($PSCmdlet.ShouldProcess($exe, "rcedit icon + version")) {
        & $rcedit $exe --set-icon (Join-Path $branding $t.Icon) `
            --set-version-string FileDescription $t.Desc `
            --set-version-string InternalName ([IO.Path]::GetFileNameWithoutExtension($t.Exe)) `
            --set-version-string OriginalFilename $t.Exe @common
        if ($LASTEXITCODE -ne 0) { throw "[postprocess] rcedit lỗi trên $($t.Exe) (exit $LASTEXITCODE)" }
    }
}

# --- Build ID ---
# Lõi Gecko dựng sẵn giữ nguyên Build ID, nên profile cũ không biết omni.ja đã
# đổi và chạy tiếp JS trong bộ đệm cũ. Ghi Build ID của lần đóng gói này vào
# firefox.exe (gAppData->buildID, cùng độ dài): mọi profile tự dựng lại bộ đệm
# đúng một lần. Build ID của xul.dll giữ nguyên vì các tiến trình con so nó.
$fx = Join-Path $outFull 'firefox.exe'
if ($PSCmdlet.ShouldProcess($fx, 'Ghi Build ID mới')) {
    $latin1 = [Text.Encoding]::Latin1
    $text = $latin1.GetString([IO.File]::ReadAllBytes($fx))
    $found = [regex]::Matches($text, '(?<!\d)20\d{12}(?=\0)')
    if ($found.Count -ne 1) { throw "[postprocess] Cần đúng 1 Build ID trong firefox.exe, thấy $($found.Count)." }
    $buildId = (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss')
    $text = $text.Remove($found[0].Index, 14).Insert($found[0].Index, $buildId)
    [IO.File]::WriteAllBytes($fx, $latin1.GetBytes($text))
    Write-Host "[postprocess] Build ID: $($found[0].Value) -> $buildId"
}

$mine = Join-Path $outFull 'minebrowser.exe'
if ($PSCmdlet.ShouldProcess($mine, 'Tạo từ firefox.exe')) {
    Copy-Item (Join-Path $outFull 'firefox.exe') $mine -Force
    & $rcedit $mine --set-version-string OriginalFilename 'minebrowser.exe' --set-version-string InternalName 'minebrowser'
    if ($LASTEXITCODE -ne 0) { throw "[postprocess] rcedit lỗi trên minebrowser.exe" }
    Write-Host "[postprocess] Xong: $mine (chưa ký số)."
}
