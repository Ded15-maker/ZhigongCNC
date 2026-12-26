# Run only after reviewing and committing the intended public source.
param([Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version, [switch]$ConfirmRelease)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Read-GitOutput {
    $out = & git @args
    if ($LASTEXITCODE) { throw 'Git failed' }
    return $out
}
if ((Read-GitOutput remote get-url --push origin) -ne 'https://github.com/Ded15-maker/ZhigongCNC.git') { throw 'Unexpected push URL' }
if ((Read-GitOutput branch --show-current) -ne 'main') { throw 'Switch to main first' }
if (Read-GitOutput status --porcelain --untracked-files=normal) { throw 'Review and commit the intended files first' }
$tag = "v$Version"
$head = Read-GitOutput rev-parse HEAD
if (!(Select-String -Path desktop/setup.iss -SimpleMatch "AppVersion=$Version" -Quiet) -or
    !(Select-String -Path desktop/Launcher.cs -SimpleMatch "AssemblyVersion(""$Version.0"")" -Quiet) -or
    !(Select-String -Path RELEASE_NOTES.md -SimpleMatch $tag -Quiet)) { throw 'Update the installer, launcher and release notes together' }
$tracked = Read-GitOutput ls-files
if ($tracked -match '(^|/)(data|release|build-native|\.venv)/|\.(db|dpapi|sqlite3?|pem|key|log|lnk)$|(^|/)\.env|^qa-') { throw 'Review private files' }
Write-Host "Release $tag from $head on Ded15-maker/ZhigongCNC"
if (!$ConfirmRelease) { Write-Host 'Preview only. Add -ConfirmRelease to push.'; return }
if (Read-GitOutput ls-remote --tags origin "refs/tags/$tag") { throw 'Tag already published' }
Read-GitOutput push --atomic origin "$($head):refs/heads/main" "$($head):refs/tags/$tag"
Write-Host 'See https://github.com/Ded15-maker/ZhigongCNC/actions for test and build status.'
