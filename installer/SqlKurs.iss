; SQL kursi — Windows installer (Inno Setup 6)
; GitHub Actions: iscc /DAppVersion=1.2.3 installer\SqlKurs.iss

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
; .NET Desktop Runtime va SQL LocalDB o'rnatuvchiga qo'shilmaydi —
; faqat kompyuterda yo'q bo'lsa, o'rnatish paytida yuklab olinadi.
#define DotNetUrl "https://aka.ms/dotnet/10.0/windowsdesktop-runtime-win-x64.exe"
#define LocalDbUrl "https://github.com/wmteam95/data-maxmudov-sql/releases/download/v" + AppVersion + "/SqlLocalDB.msi"

[Setup]
AppId={{DFF6C10F-FA8B-4FD0-94CC-42BFDD6C1189}
AppName=DM SQL (Data Maxmudov)
AppVersion={#AppVersion}
AppVerName=DM SQL {#AppVersion}
AppPublisher=Data Maxmudov (umaxmudov.uz)
AppPublisherURL=https://umaxmudov.uz/kurslar/sql
AppSupportURL=https://umaxmudov.uz
DefaultDirName={autopf}\uMaxmudov SQL kursi
DisableProgramGroupPage=yes
OutputDir=..\out
OutputBaseFilename=DMSQL-Setup-{#AppVersion}
SetupIconFile=..\src\SqlKurs\app.ico
UninstallDisplayIcon={app}\DMSQL.exe
UninstallDisplayName=DM SQL (Data Maxmudov)
CloseApplications=yes
RestartApplications=no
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
russian.InstallingDotNet=Устанавливается .NET Desktop Runtime...
english.InstallingDotNet=Installing .NET Desktop Runtime...
russian.DownloadFailed=Не удалось скачать компоненты. Проверьте интернет и нажмите «Установить» ещё раз.
english.DownloadFailed=Could not download the required components. Check your internet connection and click Install again.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\publish\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; Dastur papkasi har safar toza o'rnatiladi (1.0–1.1 dagi ichki .NET fayllari qolib ketmasin).
; Foydalanuvchi ma'lumotlari bu yerda emas (%LOCALAPPDATA%\SqlKurs), ular saqlanadi.
Type: filesandordirs; Name: "{app}\*"
Type: files; Name: "{autoprograms}\SQL kursi.lnk"
Type: files; Name: "{autodesktop}\SQL kursi.lnk"

[Icons]
Name: "{autoprograms}\DM SQL"; Filename: "{app}\DMSQL.exe"
Name: "{autodesktop}\DM SQL"; Filename: "{app}\DMSQL.exe"; Tasks: desktopicon

[Run]
Filename: "{tmp}\windowsdesktop-runtime.exe"; Parameters: "/install /quiet /norestart"; StatusMsg: "{cm:InstallingDotNet}"; Check: DotNetDownloaded; Flags: waituntilterminated
Filename: "msiexec.exe"; Parameters: "/i ""{tmp}\SqlLocalDB.msi"" /qn IACCEPTSQLLOCALDBLICENSETERMS=YES /norestart"; StatusMsg: "{cm:InstallingLocalDb}"; Check: LocalDbDownloaded; Flags: waituntilterminated
Filename: "{app}\DMSQL.exe"; Description: "{cm:LaunchProgram,DM SQL}"; Flags: nowait postinstall skipifsilent
; Dastur ichidan yangilanganda (jim rejim) dasturni qayta ochish
Filename: "{app}\DMSQL.exe"; Flags: nowait postinstall skipifnotsilent runasoriginaluser

[Code]
var
  DownloadPage: TDownloadWizardPage;
  NeedDotNet, NeedLocalDb: Boolean;

// .NET 10 Desktop Runtime (x64) o'rnatilganmi
function HasDotNet: Boolean;
var
  FindRec: TFindRec;
begin
  Result := False;
  if FindFirst(ExpandConstant('{commonpf64}\dotnet\shared\Microsoft.WindowsDesktop.App\10.*'), FindRec) then
  begin
    try
      repeat
        if (FindRec.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then Result := True;
      until Result or not FindNext(FindRec);
    finally
      FindClose(FindRec);
    end;
  end;
end;

// LocalDB yoki boshqa SQL Server (Express/Developer) bormi
function HasSqlServer: Boolean;
var
  Names: TArrayOfString;
begin
  Result := False;
  if RegGetSubkeyNames(HKLM64, 'SOFTWARE\Microsoft\Microsoft SQL Server Local DB\Installed Versions', Names) then
    Result := GetArrayLength(Names) > 0;
  if not Result then
    if RegGetValueNames(HKLM64, 'SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL', Names) then
      Result := GetArrayLength(Names) > 0;
end;

function DotNetDownloaded: Boolean;
begin
  Result := NeedDotNet and FileExists(ExpandConstant('{tmp}\windowsdesktop-runtime.exe'));
end;

function LocalDbDownloaded: Boolean;
begin
  Result := NeedLocalDb and FileExists(ExpandConstant('{tmp}\SqlLocalDB.msi'));
end;

procedure InitializeWizard;
begin
  NeedDotNet := not HasDotNet;
  NeedLocalDb := not HasSqlServer;
  DownloadPage := CreateDownloadPage(SetupMessage(msgWizardPreparing), SetupMessage(msgPreparingDesc), nil);
end;

function DownloadAll: String;
begin
  Result := '';
  DownloadPage.Clear;
  if NeedDotNet and not FileExists(ExpandConstant('{tmp}\windowsdesktop-runtime.exe')) then
    DownloadPage.Add('{#DotNetUrl}', 'windowsdesktop-runtime.exe', '');
  if NeedLocalDb and not FileExists(ExpandConstant('{tmp}\SqlLocalDB.msi')) then
    DownloadPage.Add('{#LocalDbUrl}', 'SqlLocalDB.msi', '');
  if not WizardSilent then DownloadPage.Show;
  try
    try
      DownloadPage.Download;
    except
      if DownloadPage.AbortedByUser then
        Result := 'Bekor qilindi.'
      else
        Result := CustomMessage('DownloadFailed') + #13#10#13#10 + GetExceptionMessage;
    end;
  finally
    if not WizardSilent then DownloadPage.Hide;
  end;
end;

// Oddiy o'rnatishda: "Tayyor" sahifasidan keyin yuklab olish (xato bo'lsa, shu sahifada qoladi va qayta urinish mumkin)
function NextButtonClick(CurPageID: Integer): Boolean;
var
  Err: String;
begin
  Result := True;
  if (CurPageID = wpReady) and (NeedDotNet or NeedLocalDb) then
  begin
    Err := DownloadAll;
    if Err <> '' then
    begin
      SuppressibleMsgBox(Err, mbCriticalError, MB_OK, IDOK);
      Result := False;
    end;
  end;
end;

// ---------- Jim rejim (dastur ichidan yangilash) ----------
// Jim rejimda wizard sahifalari ko'rinmaydi, shuning uchun yuklab olish uchun kichik oyna ochamiz,
// aks holda foydalanuvchi hech narsa ko'rmay, dasturni qayta ochib qo'yishi mumkin.
var
  SilentForm: TSetupForm;
  SilentLabel: TNewStaticText;
  SilentBar: TNewProgressBar;

function SilentProgress(const Url, FileName: String; const Progress, ProgressMax: Int64): Boolean;
begin
  if ProgressMax > 0 then
  begin
    SilentBar.Max := 1000;
    SilentBar.Position := Integer(Progress * 1000 div ProgressMax);
    SilentLabel.Caption := Format('%s — %d / %d MB', [FileName, Integer(Progress div 1048576), Integer(ProgressMax div 1048576)]);
  end;
  SilentForm.Refresh;
  Result := True;
end;

function SilentDownload(const Url, FileName, Title: String): String;
begin
  Result := '';
  SilentForm.Caption := 'DM SQL — yangilanmoqda';
  SilentLabel.Caption := Title;
  SilentBar.Position := 0;
  SilentForm.Show;
  SilentForm.Refresh;
  try
    DownloadTemporaryFile(Url, FileName, '', @SilentProgress);
  except
    Result := CustomMessage('DownloadFailed') + #13#10#13#10 + GetExceptionMessage;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not WizardSilent then
  begin
    // Oddiy rejimda yuklab olish NextButtonClick'da bo'lgan; fayl yo'q bo'lsa, qayta urinamiz
    if (NeedDotNet and not FileExists(ExpandConstant('{tmp}\windowsdesktop-runtime.exe'))) or
       (NeedLocalDb and not FileExists(ExpandConstant('{tmp}\SqlLocalDB.msi'))) then
      Result := DownloadAll;
    exit;
  end;
  if not (NeedDotNet or NeedLocalDb) then exit;

  SilentForm := CreateCustomForm(ScaleX(440), ScaleY(130), False, True);
  SilentForm.BorderIcons := [];
  SilentLabel := TNewStaticText.Create(SilentForm);
  SilentLabel.Parent := SilentForm;
  SilentLabel.Left := ScaleX(16);
  SilentLabel.Top := ScaleY(18);
  SilentLabel.Width := SilentForm.ClientWidth - ScaleX(32);
  SilentLabel.AutoSize := False;
  SilentBar := TNewProgressBar.Create(SilentForm);
  SilentBar.Parent := SilentForm;
  SilentBar.Left := ScaleX(16);
  SilentBar.Top := ScaleY(52);
  SilentBar.Width := SilentForm.ClientWidth - ScaleX(32);
  SilentBar.Height := ScaleY(18);
  try
    if NeedDotNet and not FileExists(ExpandConstant('{tmp}\windowsdesktop-runtime.exe')) then
      Result := SilentDownload('{#DotNetUrl}', 'windowsdesktop-runtime.exe', '.NET Desktop Runtime yuklanmoqda…');
    if (Result = '') and NeedLocalDb and not FileExists(ExpandConstant('{tmp}\SqlLocalDB.msi')) then
      Result := SilentDownload('{#LocalDbUrl}', 'SqlLocalDB.msi', 'SQL LocalDB yuklanmoqda…');
  finally
    SilentForm.Close;
  end;
  // Jim rejimda xatoni yashirmaymiz: foydalanuvchi nima bo'lganini bilishi kerak
  if Result <> '' then
    MsgBox('DM SQL yangilanmadi.' + #13#10#13#10 + Result + #13#10#13#10 +
      'Yangi versiyani qo''lda o''rnatish: github.com/wmteam95/data-maxmudov-sql/releases', mbError, MB_OK);
end;
