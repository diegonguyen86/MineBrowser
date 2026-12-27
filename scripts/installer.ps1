<#
.SYNOPSIS
  Tạo bộ cài dist\MineBrowser-Setup-<phiên bản>.exe từ dist\MineBrowser.
.DESCRIPTION
  Chạy sau scripts\postprocess.ps1. Dùng NSIS mà `mach bootstrap` đã cài và các plugin NSIS trong
  mã nguồn Firefox. Giao diện (installer\ui) biên dịch bằng csc có sẵn trong Windows.
  Bộ cài chưa ký số.
.EXAMPLE
  scripts\installer.ps1
#>
[CmdletBinding()]
param(
    [string]$Engine = 'D:\mozbuild\engine',
    [string]$MakeNsis = (Join-Path $env:USERPROFILE '.mozbuild\nsis\Bin\makensis.exe'),
    # Thư mục có ApplicationID.dll, CityHash.dll và ShellLink.dll.
    [string]$Plugins = (Join-Path $Engine 'other-licenses\nsis\Plugins')
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $repoRoot 'dist'
$source = Join-Path $dist 'MineBrowser'
if (-not (Test-Path (Join-Path $source 'minebrowser.exe'))) {
    throw "[installer] Không thấy $source\minebrowser.exe. Chạy scripts\postprocess.ps1 trước."
}
if (-not (Test-Path $MakeNsis)) { throw "[installer] Không thấy $MakeNsis (scripts\mach.ps1 bootstrap sẽ cài NSIS)." }

$core = ((Get-Content (Join-Path $source 'application.ini') | Where-Object { $_ -like 'Version=*' }) -replace '^Version=', '').Trim()
$prefs = Get-Content -Raw (Join-Path $repoRoot 'src\browser\branding\minebrowser\pref\firefox-branding.js')
$version = [regex]::Match($prefs, 'pref\("minebrowser\.version", "(\d+(?:\.\d+){3})"\)').Groups[1].Value
if (-not $version.StartsWith("$core.")) {
    throw "[installer] minebrowser.version ($version) phải là phiên bản lõi ($core) thêm một số."
}

# Lệnh xoá từng tệp, thư mục con trước thư mục cha. Trong NSIS, $ phải viết là $$.
$prefix = (Get-Item $source).FullName.Length
$files = Get-ChildItem -LiteralPath $source -Recurse -File -Force
$dirs = Get-ChildItem -LiteralPath $source -Recurse -Directory -Force | Sort-Object { $_.FullName.Length } -Descending
$lines = @($files | ForEach-Object { 'Delete "$INSTDIR' + $_.FullName.Substring($prefix).Replace('$', '$$') + '"' })
$lines += @($dirs | ForEach-Object { 'RMDir "$INSTDIR' + $_.FullName.Substring($prefix).Replace('$', '$$') + '"' })
$list = Join-Path ([IO.Path]::GetTempPath()) "minebrowser-files-$PID.nsh"
[IO.File]::WriteAllLines($list, [string[]]$lines, [Text.UTF8Encoding]::new($true))

# Cửa sổ cài đặt: WPF trên .NET Framework, có sẵn trong Windows 10 và 11.
$branding = Join-Path $repoRoot 'src\browser\branding\minebrowser'
$uiSource = Join-Path $repoRoot 'installer\ui'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$ui = Join-Path ([IO.Path]::GetTempPath()) "MineSetupUI-$PID.exe"
& (Join-Path $framework 'csc.exe') /nologo /utf8output /codepage:65001 /target:winexe /optimize+ /warnaserror+ `
    "/out:$ui" "/win32icon:$branding\firefox.ico" "/win32manifest:$uiSource\Setup.manifest" `
    "/resource:$uiSource\SetupWindow.xaml,SetupWindow.xaml" "/lib:$framework\WPF" `
    /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll `
    /r:System.Windows.Forms.dll /r:UIAutomationTypes.dll "$uiSource\Setup.cs"
if ($LASTEXITCODE -ne 0) { throw "[installer] csc lỗi (exit $LASTEXITCODE)" }

$out = Join-Path $dist "MineBrowser-Setup-$version.exe"
$sizeKb = [int](($files | Measure-Object Length -Sum).Sum / 1KB)
try {
    & $MakeNsis /V2 /WX /INPUTCHARSET UTF8 `
        "/DVERSION=$version" "/DVERSION4=$version" "/DSIZE_KB=$sizeKb" `
        "/DSOURCE=$source" "/DOUTFILE=$out" "/DFILELIST=$list" "/DUI=$ui" `
        "/DLICENSE=$(Join-Path $repoRoot 'LICENSE')" `
        "/DBRANDING=$branding" `
        "/DPLUGINS=$Plugins" `
        (Join-Path $repoRoot 'installer\minebrowser.nsi')
    if ($LASTEXITCODE -ne 0) { throw "[installer] makensis lỗi (exit $LASTEXITCODE)" }
}
finally { Remove-Item -LiteralPath $list, $ui -ErrorAction SilentlyContinue }
Write-Host "[installer] Xong: $out ($([math]::Round((Get-Item $out).Length / 1MB)) MB, $($files.Count) tệp, chưa ký số)."
Write-Host "[installer] SHA256: $((Get-FileHash $out).Hash.ToLower())"
