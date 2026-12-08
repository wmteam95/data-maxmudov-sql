; SQL kursi — Windows installer (Inno Setup 6)
; GitHub Actions: iscc /DAppVersion=1.2.3 installer\SqlKurs.iss

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{DFF6C10F-FA8B-4FD0-94CC-42BFDD6C1189}
AppName=SQL kursi (uMaxmudov.uz)
AppVersion={#AppVersion}
AppVerName=SQL kursi {#AppVersion}
AppPublisher=uMaxmudov.uz
AppPublisherURL=https://umaxmudov.uz/kurslar/sql
AppSupportURL=https://umaxmudov.uz
DefaultDirName={autopf}\uMaxmudov SQL kursi
DisableProgramGroupPage=yes
OutputDir=..\out
OutputBaseFilename=SqlKurs-Setup-{#AppVersion}
SetupIconFile=..\src\SqlKurs\app.ico
UninstallDisplayIcon={app}\SqlKurs.exe
UninstallDisplayName=SQL kursi (uMaxmudov.uz)
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern
MinVersion=10.0.17763

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
russian.InstallingLocalDb=Устанавливается SQL Server LocalDB (SQL muhiti)...
english.InstallingLocalDb=Installing SQL Server LocalDB...

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\publish\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\prereq\SqlLocalDB.msi"; DestDir: "{app}\prereq"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\SQL kursi"; Filename: "{app}\SqlKurs.exe"
Name: "{autodesktop}\SQL kursi"; Filename: "{app}\SqlKurs.exe"; Tasks: desktopicon

[Run]
Filename: "msiexec.exe"; Parameters: "/i ""{app}\prereq\SqlLocalDB.msi"" /qn IACCEPTSQLLOCALDBLICENSETERMS=YES /norestart"; StatusMsg: "{cm:InstallingLocalDb}"; Check: NeedsLocalDb; Flags: waituntilterminated
Filename: "{app}\SqlKurs.exe"; Description: "{cm:LaunchProgram,SQL kursi}"; Flags: nowait postinstall skipifsilent

[Code]
function NeedsLocalDb: Boolean;
var
  Names: TArrayOfString;
begin
  Result := True;
  if RegGetSubkeyNames(HKLM64, 'SOFTWARE\Microsoft\Microsoft SQL Server Local DB\Installed Versions', Names) then
    Result := GetArrayLength(Names) = 0;
end;
