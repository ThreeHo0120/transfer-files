#ifdef Offline
  #define WebViewInstaller "WebView2Setup-x64.exe"
  #define InstallerName "Fangcun-Setup-x64-Offline"
#else
  #define WebViewInstaller "WebView2Bootstrapper.exe"
  #define InstallerName "Fangcun-Setup-x64"
#endif

[Setup]
AppId=Fangcun.Desktop
AppName=Fangcun
AppVersion=1.12.1
DefaultDirName={localappdata}\Programs\Fangcun
DefaultGroupName=Fangcun
DisableDirPage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
SetupIconFile=windows\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\fangcun.exe
OutputDir=..\dist
OutputBaseFilename={#InstallerName}
Compression=lzma2
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked
Name: "autostart"; Description: "Start Fangcun when I sign in to Windows"; GroupDescription: "Startup:"

[Files]
Source: "..\dist\fangcun-desktop-stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\.tools\{#WebViewInstaller}"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\Fangcun"; Filename: "{app}\fangcun.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\Fangcun"; Filename: "{app}\fangcun.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "Fangcun"; ValueData: """{app}\fangcun.exe"""; Flags: uninsdeletevalue; Tasks: autostart
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "Fangcun"; Flags: deletevalue; Tasks: not autostart

[Run]
Filename: "{app}\fangcun.exe"; Description: "Launch Fangcun"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Command: String;
begin
  if CurUninstallStep <> usPostUninstall then Exit;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Fangcun', Command)
    and (CompareText(Command, '"' + ExpandConstant('{app}\fangcun.exe') + '"') = 0) then
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Fangcun');
end;

function HasWebView2: Boolean;
var
  Version: String;
begin
  Result := (RegQueryStringValue(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0'))
    or (RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0'));
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ExitCode: Integer;
begin
  Result := '';
  if HasWebView2 then Exit;
  ExtractTemporaryFile('{#WebViewInstaller}');
  if not Exec(ExpandConstant('{tmp}\{#WebViewInstaller}'), '/silent /install', '',
    SW_HIDE, ewWaitUntilTerminated, ExitCode) then begin
    Result := 'Unable to start the Microsoft Edge WebView2 Runtime installer.';
    Exit;
  end;
  if not HasWebView2 then begin
    Result := Format('Microsoft Edge WebView2 Runtime is unavailable. Installer exit code: %d.', [ExitCode]);
#ifndef Offline
    Result := Result + ' Check your internet connection or use Fangcun-Setup-x64-Offline.exe.';
#endif
  end;
end;
