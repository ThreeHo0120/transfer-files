[Setup]
AppId=Fangcun.Browser
AppName=Fangcun Browser Edition
AppVersion=1.12.1
DefaultDirName={localappdata}\Programs\Fangcun Browser
DisableDirPage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x86compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=windows\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\FangcunBrowser.exe
OutputDir=..\dist
OutputBaseFilename=Fangcun-Setup-x86
Compression=lzma2
SolidCompression=yes
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked
Name: "autostart"; Description: "Start the server when I sign in to Windows"; GroupDescription: "Startup:"

[Files]
Source: "..\dist\fangcun-x86-stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Fangcun Browser Edition"; Filename: "{app}\FangcunBrowser.exe"; Parameters: "--open"; WorkingDir: "{app}"
Name: "{autodesktop}\Fangcun Browser Edition"; Filename: "{app}\FangcunBrowser.exe"; Parameters: "--open"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "FangcunBrowser"; ValueData: """{app}\FangcunBrowser.exe"""; Tasks: autostart
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "FangcunBrowser"; Flags: deletevalue; Tasks: not autostart

[Run]
Filename: "{app}\FangcunBrowser.exe"; Parameters: "--open"; Description: "Launch Fangcun in your browser"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Command: String;
begin
  if CurUninstallStep <> usPostUninstall then Exit;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'FangcunBrowser', Command)
    and (CompareText(Command, '"' + ExpandConstant('{app}\FangcunBrowser.exe') + '"') = 0) then
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'FangcunBrowser');
end;
