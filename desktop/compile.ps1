param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$root=Join-Path $PWD 'build-native\app'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /codepage:65001 /platform:x64 /optimize+ /target:winexe /win32manifest:desktop\app.manifest /win32icon:build-native\cnc.ico /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$root\Microsoft.Web.WebView2.Core.dll" "/r:$root\Microsoft.Web.WebView2.WinForms.dll" "/out:$root\ZhigongCNC.exe" desktop\Launcher.cs desktop\Updates.cs
if ($LASTEXITCODE) {throw 'Desktop compilation failed'}
if ($Test) {
    & $compiler /nologo /codepage:65001 /platform:x64 /target:exe /main:UpdateTests /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$root\Microsoft.Web.WebView2.Core.dll" "/r:$root\Microsoft.Web.WebView2.WinForms.dll" "/out:$root\UpdateTests.exe" desktop\Launcher.cs desktop\Updates.cs desktop\UpdateTests.cs
    if ($LASTEXITCODE) {throw 'Test compilation failed'}
    try {
        & "$root\UpdateTests.exe"
        if ($LASTEXITCODE) {throw 'Update tests failed'}
    } finally { Remove-Item -LiteralPath "$root\UpdateTests.exe" }
}
