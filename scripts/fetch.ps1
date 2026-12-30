<#
.SYNOPSIS
  Clone hoặc cập nhật mã nguồn Firefox về D:\mozbuild\engine theo upstream.json.
.EXAMPLE
  scripts\fetch.ps1
  scripts\fetch.ps1 -WhatIf
  scripts\fetch.ps1 -Depth 200
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$Engine = 'D:\mozbuild\engine',
    [string]$UpstreamFile = '',
    [int]$Depth = 1,
    [switch]$Full
)

$ErrorActionPreference = 'Stop'

if (-not $UpstreamFile) {
    $UpstreamFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'upstream.json'
}

if (-not (Test-Path $UpstreamFile)) {
    throw "Không tìm thấy $UpstreamFile"
}

$upstream = Get-Content -Raw -Encoding UTF8 $UpstreamFile | ConvertFrom-Json
if (-not $upstream.repo -or -not $upstream.ref) {
    throw "upstream.json thiếu trường 'repo' hoặc 'ref'."
}

$repo = [string]$upstream.repo
$ref = [string]$upstream.ref
Write-Host "[fetch.ps1] Upstream: $repo @ $ref (version: $($upstream.version))"

$gitDir = Join-Path $Engine '.git'
if (-not (Test-Path $gitDir)) {
    if ((Test-Path $Engine) -and (Get-ChildItem -Force $Engine | Measure-Object).Count -gt 0) {
        throw "Thư mục $Engine đã tồn tại nhưng không phải git repo. Hãy kiểm tra hoặc xoá thủ công."
    }

    $parent = Split-Path -Parent $Engine
    if ($parent -and -not (Test-Path $parent)) {
        if ($PSCmdlet.ShouldProcess($parent, 'Tạo thư mục cha')) {
            New-Item -ItemType Directory -Force $parent | Out-Null
        }
    }

    $cloneArgs = @('clone', '--branch', $ref, '--single-branch')
    if (-not $Full -and $Depth -gt 0) {
        $cloneArgs += @('--depth', "$Depth")
    }
    $cloneArgs += @($repo, $Engine)

    if ($PSCmdlet.ShouldProcess($Engine, "git $($cloneArgs -join ' ')")) {
        Write-Host "[fetch.ps1] Đang clone về $Engine ..."
        & git @cloneArgs
        if ($LASTEXITCODE -ne 0) {
            throw "git clone thất bại (exit code $LASTEXITCODE)"
        }
    }
} else {
    $currentRemote = (& git -C $Engine remote get-url origin 2>$null)
    if ($LASTEXITCODE -eq 0 -and $currentRemote -ne $repo) {
        if ($PSCmdlet.ShouldProcess($Engine, "Cập nhật origin URL -> $repo")) {
            Write-Host "[fetch.ps1] Cập nhật remote origin: $currentRemote -> $repo"
            & git -C $Engine remote set-url origin $repo
            if ($LASTEXITCODE -ne 0) { throw "git remote set-url thất bại" }
        }
    }

    $depthArgs = @()
    if (-not $Full -and $Depth -gt 0) {
        $depthArgs = @('--depth', "$Depth")
    }

    if ($PSCmdlet.ShouldProcess($Engine, "Fetch và checkout $ref")) {
        Write-Host "[fetch.ps1] Đang fetch $ref trong $Engine ..."
        # Thử fetch như tag trước; nếu không phải tag thì fetch như branch.
        & git -C $Engine ls-remote --exit-code --tags origin "refs/tags/$ref" *> $null
        $isTag = ($LASTEXITCODE -eq 0)

        if ($isTag) {
            & git -C $Engine fetch @depthArgs origin "refs/tags/${ref}:refs/tags/${ref}"
            if ($LASTEXITCODE -ne 0) { throw "git fetch tag $ref thất bại" }
            & git -C $Engine checkout -f $ref
            if ($LASTEXITCODE -ne 0) { throw "git checkout $ref thất bại" }
        } else {
            & git -C $Engine fetch @depthArgs origin "${ref}:refs/remotes/origin/${ref}"
            if ($LASTEXITCODE -ne 0) { throw "git fetch branch $ref thất bại" }
            & git -C $Engine checkout -f -B $ref "refs/remotes/origin/${ref}"
            if ($LASTEXITCODE -ne 0) { throw "git checkout $ref thất bại" }
        }
    }
}

# Bản dịch tiếng Việt chính thức của Mozilla, đúng bản mà Firefox này dùng.
$l10n = Join-Path (Split-Path -Parent $Engine) 'l10n'
if ($PSCmdlet.ShouldProcess($l10n, 'Lấy bản dịch vi')) {
    $changesets = Get-Content -Raw (Join-Path $Engine 'browser\locales\l10n-changesets.json') | ConvertFrom-Json
    $revision = $changesets.vi.revision
    if (-not (Test-Path (Join-Path $l10n '.git'))) {
        & git clone --filter=blob:none --no-checkout https://github.com/mozilla-l10n/firefox-l10n.git $l10n
        if ($LASTEXITCODE -ne 0) { throw "git clone bản dịch thất bại" }
        & git -C $l10n sparse-checkout set vi
    } else {
        & git -C $l10n fetch --quiet origin
    }
    & git -C $l10n checkout --quiet -f $revision
    if ($LASTEXITCODE -ne 0) { throw "git checkout bản dịch $revision thất bại" }
    Write-Host "[fetch.ps1] Bản dịch vi: $revision"
}

if (-not $WhatIfPreference -and (Test-Path $gitDir)) {
    $head = & git -C $Engine rev-parse --short HEAD
    Write-Host "[fetch.ps1] Hoàn tất. HEAD = $head ($ref)"
}
