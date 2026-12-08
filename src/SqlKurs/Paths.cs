using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace SqlKurs;

/// <summary>Dastur papkalari va sozlamalar.</summary>
public static class Paths
{
    public static readonly string AppDir = AppContext.BaseDirectory;
    public static readonly string WwwRoot = Path.Combine(AppDir, "wwwroot");
    public static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SqlKurs");
    public static readonly string Cache = Path.Combine(Data, "cache");
    public static readonly string FileCache = Path.Combine(Cache, "files");
    public static readonly string WebViewData = Path.Combine(Data, "WebView2");
    public static readonly string SettingsFile = Path.Combine(Data, "settings.json");
    public static readonly string LogFile = Path.Combine(Data, "log.txt");

    /// <summary>SQL Server xizmati ham o'qiy oladigan umumiy papka (.bak fayllar uchun).</summary>
    public static readonly string SharedBackups = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonDocuments), "SqlKurs");

    static Paths()
    {
        Directory.CreateDirectory(Data);
        Directory.CreateDirectory(Cache);
        Directory.CreateDirectory(FileCache);
    }
}

public static class Settings
{
    private static readonly object Gate = new();

    public static string? Get(string key)
    {
        lock (Gate)
        {
            try
            {
                if (!File.Exists(Paths.SettingsFile)) return null;
                var node = JsonNode.Parse(File.ReadAllText(Paths.SettingsFile));
                return node?[key]?.GetValue<string>();
            }
            catch { return null; }
        }
    }

    public static void Set(string key, string? value)
    {
        lock (Gate)
        {
            JsonObject obj;
            try
            {
                obj = File.Exists(Paths.SettingsFile)
                    ? JsonNode.Parse(File.ReadAllText(Paths.SettingsFile)) as JsonObject ?? new JsonObject()
                    : new JsonObject();
            }
            catch { obj = new JsonObject(); }
            obj[key] = value;
            File.WriteAllText(Paths.SettingsFile, obj.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        }
    }
}

public static class Log
{
    private static readonly object Gate = new();

    public static void Write(string text)
    {
        lock (Gate)
        {
            try
            {
                var fi = new FileInfo(Paths.LogFile);
                if (fi.Exists && fi.Length > 1_000_000) fi.Delete();
                File.AppendAllText(Paths.LogFile, $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {text}{Environment.NewLine}");
            }
            catch { /* log yozilmasa ham dastur ishlayversin */ }
        }
    }
}
