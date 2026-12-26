$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$root=Join-Path $PWD 'build-native\app'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /codepage:65001 /platform:x64 /optimize+ /target:winexe /win32manifest:desktop\app.manifest /win32icon:build-native\cnc.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$root\Microsoft.Web.WebView2.Core.dll" "/r:$root\Microsoft.Web.WebView2.WinForms.dll" "/out:$root\ZhigongCNC.exe" desktop\Launcher.cs
if ($LASTEXITCODE) {throw 'Desktop compilation failed'}
