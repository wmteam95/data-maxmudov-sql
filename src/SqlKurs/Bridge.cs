using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32;

namespace SqlKurs;

/// <summary>WebView2 dagi JS dan kelgan buyruqlarni bajaradi.</summary>
public sealed class Bridge
{
    private readonly CourseService _course = new();
    private readonly SqlService _sql = new();
    private readonly PracticeService _practice = new();
    private readonly System.Windows.Window _owner;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Bridge(System.Windows.Window owner) => _owner = owner;

    /// <summary>Hujjatlar\DM SQL — o'quvchining .sql fayllari uchun odatiy papka.</summary>
    private static string SqlFilesDir()
    {
        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "DM SQL");
        try { Directory.CreateDirectory(dir); } catch { /* */ }
        return dir;
    }

    public async Task<object?> HandleAsync(string cmd, JsonNode? a)
    {
        string S(string key) => a?[key]?.GetValue<string>() ?? throw new Exception($"'{key}' parametri kerak");
        string? SO(string key) => a?[key] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        bool B(string key) => a?[key] is JsonValue v && v.TryGetValue<bool>(out var b) && b;

        switch (cmd)
        {
            case "appInfo":
                return new { version = UpdateService.CurrentVersion, dataDir = Paths.Data };

            case "getSite":
                return await _course.GetSiteAsync();

            case "practicePack":
                return await _practice.GetPackAsync(B("refresh"));

            case "practiceExpected":
                return await _practice.ExpectedAsync(_sql.Server ?? throw new Exception("SQL Server'ga ulanilmagan"), S("id"));

            case "practiceRun":
                return await _practice.RunAsync(_sql.Server ?? throw new Exception("SQL Server'ga ulanilmagan"), S("id"), S("sql"), B("check"));

            case "openSqlFile":
            {
                var dir = SqlFilesDir();
                var dlg = new OpenFileDialog
                {
                    Title = "SQL faylni ochish",
                    Filter = "SQL fayllar (*.sql)|*.sql|Matn fayllar (*.txt)|*.txt|Barcha fayllar|*.*",
                    InitialDirectory = Settings.Get("lastSqlDir") is string ld && Directory.Exists(ld) ? ld : dir,
                };
                if (dlg.ShowDialog(_owner) != true) return null;
                Settings.Set("lastSqlDir", Path.GetDirectoryName(dlg.FileName));
                var text = CourseService.DecodeText(await File.ReadAllBytesAsync(dlg.FileName));
                return new { name = Path.GetFileName(dlg.FileName), path = dlg.FileName, text };
            }

            case "saveSqlFile":
            {
                var text = a?["text"]?.GetValue<string>() ?? "";
                var path = SO("path");
                if (string.IsNullOrEmpty(path) || !Directory.Exists(Path.GetDirectoryName(path)))
                {
                    var name = SO("name") ?? "Query.sql";
                    name = string.Concat(name.Split(Path.GetInvalidFileNameChars()));
                    if (!name.EndsWith(".sql", StringComparison.OrdinalIgnoreCase)) name += ".sql";
                    var dlg = new SaveFileDialog
                    {
                        Title = "SQL faylni saqlash",
                        FileName = name,
                        DefaultExt = ".sql",
                        Filter = "SQL fayllar (*.sql)|*.sql|Barcha fayllar|*.*",
                        InitialDirectory = Settings.Get("lastSqlDir") is string ld && Directory.Exists(ld) ? ld : SqlFilesDir(),
                    };
                    if (dlg.ShowDialog(_owner) != true) return null;
                    path = dlg.FileName;
                    Settings.Set("lastSqlDir", Path.GetDirectoryName(path));
                }
                // UTF-8 BOM bilan: SSMS o'zbekcha harflarni to'g'ri ochishi uchun
                await File.WriteAllTextAsync(path, text, new System.Text.UTF8Encoding(true));
                return new { path, name = Path.GetFileName(path) };
            }

            case "getApps":
                return await _course.GetAppsAsync();

            case "checkUpdate":
                return await UpdateService.CheckAsync();

            case "installUpdate":
                await UpdateService.InstallAsync(S("url"), S("version"));
                return true;

            case "setZoom":
            {
                var f = a?["factor"] is JsonValue zv && zv.TryGetValue<double>(out var d) ? d : 1.0;
                ((MainWindow)_owner).SetZoom(Math.Clamp(f, 0.5, 2.0));
                return true;
            }

            case "getCourse":
            {
                var (course, source) = await _course.GetCourseAsync(B("refresh"));
                return new { course, source };
            }

            case "sqlStatus":
            case "sqlConnect":
            {
                var server = cmd == "sqlConnect" ? SO("server") : null;
                return await Task.Run(() => _sql.ConnectAsync(server));
            }

            case "listDatabases":
                return await Task.Run(() => _sql.ListDatabasesAsync());

            case "scriptObject":
                return await Task.Run(() => _sql.ScriptObjectAsync(S("database"), S("schema"), S("name")));

            case "listObjects":
                return await Task.Run(() => _sql.ListObjectsAsync(S("database")));

            case "setDatabase":
            {
                var db = await Task.Run(() => _sql.SetDatabaseAsync(S("sessionId"), S("database")));
                return new { database = db };
            }

            case "sqlExecute":
            {
                var id = S("sessionId");
                var script = S("script");
                var db = SO("database");
                return await Task.Run(() => _sql.ExecuteAsync(id, script, db));
            }

            case "sqlCancel":
                _sql.Cancel(S("sessionId"));
                return true;

            case "sqlCloseSession":
                _sql.CloseSession(S("sessionId"));
                return true;

            case "getFileText":
                return await _course.GetTextAsync(S("url"), S("name"));

            case "saveFile":
            {
                var name = S("name");
                var dlg = new SaveFileDialog
                {
                    FileName = name,
                    Title = "Faylni saqlash",
                    InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) + "\\Downloads",
                    Filter = "Barcha fayllar|*.*",
                };
                if (dlg.ShowDialog(_owner) != true) return new { path = (string?)null };
                var src = await _course.DownloadAsync(S("url"), name);
                File.Copy(src, dlg.FileName, true);
                return new { path = dlg.FileName };
            }

            case "openFile":
            {
                var path = await _course.DownloadAsync(S("url"), S("name"));
                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
                return true;
            }

            case "openExternal":
            {
                var url = S("url");
                if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http"))
                    throw new Exception("Noto'g'ri havola");
                Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
                return true;
            }

            case "restoreBak":
            {
                var name = S("name");
                var path = await _course.DownloadAsync(S("url"), name);
                var overwrite = B("overwrite");
                return await Task.Run(() => _sql.RestoreAsync(path, name, overwrite));
            }

            case "installLocalDb":
                await LocalDbInstaller.InstallAsync();
                return new { installed = true };

            default:
                throw new Exception("Noma'lum buyruq: " + cmd);
        }
    }
}
