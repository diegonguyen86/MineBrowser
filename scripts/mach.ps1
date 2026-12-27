# BẢN NHÁP — task T0.3 phải chạy thử và sửa cho đúng (xem skill mozbuild-mach).
# Chạy lệnh mach của Firefox trong môi trường MozillaBuild từ PowerShell.
#   scripts\mach.ps1 build
#   scripts\mach.ps1 -Config release build
#   scripts\mach.ps1 run
[CmdletBinding(PositionalBinding = $false)]
param(
    [ValidateSet('dev', 'release', 'vanilla')]
    [string]$Config = 'dev',
    [string]$Engine = 'D:\mozbuild\engine',
    [string]$MozillaBuild = 'C:\mozilla-build',
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$MachArgs
)
$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
$bash = Join-Path $MozillaBuild 'msys2\usr\bin\bash.exe'
if (-not (Test-Path $bash)) { throw "Không thấy $bash — cần cài MozillaBuild (task T0.1)." }
if (-not (Test-Path (Join-Path $Engine 'mach'))) { throw "Không thấy mach trong $Engine — chạy scripts\fetch.ps1 trước." }
if (-not $MachArgs) { throw 'Thiếu lệnh mach, ví dụ: scripts\mach.ps1 build' }

function ConvertTo-MsysPath([string]$p) {
    $full = [IO.Path]::GetFullPath($p)
    '/' + $full.Substring(0, 1).ToLower() + $full.Substring(2).Replace('\', '/')
}

$mozconfig = Join-Path $repo "mozconfigs\$Config.mozconfig"
if (-not (Test-Path $mozconfig)) { throw "Không thấy $mozconfig" }

$logDir = Join-Path $repo 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $logDir ("mach-{0}-{1}.log" -f ($MachArgs[0] -replace '[^\w-]', ''), $stamp)

# Bash nhận lệnh dạng chuỗi: bọc mỗi tham số trong dấu nháy đơn.
$quoted = ($MachArgs | ForEach-Object { "'" + ($_ -replace "'", "'\''") + "'" }) -join ' '
$cmd = "cd '$(ConvertTo-MsysPath $Engine)' && export MOZCONFIG='$(ConvertTo-MsysPath $mozconfig)' && ./mach $quoted"

# Giống start-shell.bat (MozillaBuild 4.x): MOZILLABUILD có dấu \ cuối, msys2_shell.cmd -full-path
# = MSYS2_PATH_TYPE=inherit (giữ PATH Windows), MSYSTEM mặc định MSYS, CHERE_INVOKING để bash -l không cd về HOME.
$env:MOZILLABUILD = $MozillaBuild.TrimEnd('\') + '\'
$env:MSYSTEM = 'MSYS'
$env:MSYS2_PATH_TYPE = 'inherit'
$env:CHERE_INVOKING = '1'
$env:Path = (Join-Path $MozillaBuild 'python3') + ';' + $env:Path
$env:PYTHONIOENCODING = 'utf-8'
$env:PYTHONUTF8 = '1'
foreach ($v in 'CYGWIN', 'INCLUDE', 'LIB', 'GITDIR') { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }

Write-Host "[mach.ps1] $cmd"
Write-Host "[mach.ps1] log: $log"
$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $bash -l -c $cmd 2>&1 | Tee-Object -FilePath $log
$ErrorActionPreference = $previousErrorActionPreference
$code = $LASTEXITCODE
Write-Host "[mach.ps1] exit code: $code"
exit $code
