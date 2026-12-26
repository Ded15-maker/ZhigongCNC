[Setup]
AppId=Zhigong.CNC.Desktop
AppName=智工 CNC 桌面版
AppVersion=0.9.1
AppVerName=智工 CNC 桌面版 0.9.1
VersionInfoVersion=0.9.1.0
VersionInfoDescription=智工 CNC 桌面版安装程序
AppPublisher=智工 CNC
DefaultDirName={localappdata}\Programs\ZhigongCNC
DefaultGroupName=智工 CNC
DisableProgramGroupPage=yes
DisableDirPage=yes
DisableWelcomePage=no
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
PrivilegesRequired=lowest
SetupIconFile=..\build-native\cnc.ico
UninstallDisplayIcon={app}\ZhigongCNC.exe
UninstallDisplayName=智工 CNC 桌面版
OutputDir=..\release
OutputBaseFilename=ZhigongCNC-0.9.1-Windows-x64-Setup
Compression=lzma2/fast
SolidCompression=yes
LZMANumBlockThreads=2
CloseApplications=yes
RestartApplications=no
ChangesAssociations=no
UsePreviousAppDir=no
AllowCancelDuringInstall=yes

[Languages]
Name: "zhcn"; MessagesFile: "..\build-native\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式"

[Files]
Source: "..\build-native\app\*"; DestDir: "{app}"; Excludes: "*.pyc,*.sqlite3,*.dpapi,*.log,__pycache__"; Flags: ignoreversion recursesubdirs
Source: "..\build-native\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build-native\vc_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsVC

[Icons]
Name: "{group}\智工 CNC 桌面版"; Filename: "{app}\ZhigongCNC.exe"; WorkingDir: "{app}"
Name: "{group}\智工 CNC 使用说明"; Filename: "{app}\使用说明.txt"
Name: "{userdesktop}\智工 CNC 桌面版"; Filename: "{app}\ZhigongCNC.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{tmp}\vc_redist.x64.exe"; Parameters: "/install /passive /norestart"; StatusMsg: "正在安装 Microsoft Visual C++ 运行库…"; Flags: shellexec waituntilterminated; Check: NeedsVC
Filename: "{app}\ZhigongCNC.exe"; WorkingDir: "{app}"; Description: "打开智工 CNC 桌面版"; Flags: postinstall nowait skipifsilent

Filename: "{app}\ZhigongCNC.exe"; WorkingDir: "{app}"; Flags: nowait; Check: RestartAfterUpdate

[Code]
function RestartAfterUpdate: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:ZGUPDATE|0}') = '1');
end;

function NeedsVC: Boolean;
var
  Installed, Minor: Cardinal;
  Key: String;
begin
  Key := 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64';
  Result := not (RegQueryDWordValue(HKLM64, Key, 'Installed', Installed) and (Installed = 1)
     and RegQueryDWordValue(HKLM64, Key, 'Minor', Minor) and (Minor >= 44));
end;
