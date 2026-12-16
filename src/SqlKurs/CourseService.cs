using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace SqlKurs;

/// <summary>Kurs ma'lumotlarini umaxmudov.uz API'dan oladi va keshlaydi.</summary>
public sealed class CourseService
{
    public const string SiteHost = "umaxmudov.uz";
    private const string BaseUrl = "https://umaxmudov.uz";
    private const string CourseSlug = "sql";

    private static readonly string CourseCacheFile = Path.Combine(Paths.Cache, "course.json");

    public static readonly HttpClient Http = CreateClient();

    private static HttpClient CreateClient()
    {
        var c = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        c.DefaultRequestHeaders.UserAgent.ParseAdd("DMSQL/" + UpdateService.CurrentVersion + " (+https://umaxmudov.uz)");
        return c;
    }

    public async Task<(JsonNode course, string source)> GetCourseAsync(bool refresh)
    {
        // Kesh yangi bo'lsa (6 soatdan kam) — darhol qaytaramiz
        if (!refresh && File.Exists(CourseCacheFile) &&
            DateTime.Now - File.GetLastWriteTime(CourseCacheFile) < TimeSpan.FromHours(6))
        {
            var cached = TryRead(CourseCacheFile);
            if (cached != null) return (cached, "network");
        }

        try
        {
            var course = await FetchCourseAsync();
            await File.WriteAllTextAsync(CourseCacheFile, course.ToJsonString());
            return (course, "network");
        }
        catch (Exception ex)
        {
            Log.Write("Course fetch failed: " + ex.Message);
            var cached = TryRead(CourseCacheFile);
            if (cached != null) return (cached, "cache");
            var snap = TryRead(Path.Combine(Paths.WwwRoot, "course-snapshot.json"));
            if (snap != null) return (snap, "snapshot");
            throw new Exception("Internet yo'q va saqlangan nusxa topilmadi.");
        }
    }

    private static JsonNode? TryRead(string path)
    {
        try { return File.Exists(path) ? JsonNode.Parse(File.ReadAllText(path)) : null; }
        catch { return null; }
    }

    private static async Task<JsonNode> FetchCourseAsync()
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        var json = await Http.GetStringAsync($"{BaseUrl}/api/courses/{CourseSlug}", cts.Token);
        var root = JsonNode.Parse(json) ?? throw new Exception("Bo'sh javob");
        var data = root["data"] ?? throw new Exception("API javobida 'data' yo'q");

        // Har bir dars uchun fayllar va havolalarni parallel olamiz
        var lessons = new List<JsonObject>();
        foreach (var s in data["sections"]!.AsArray())
            foreach (var l in s!["lessons"]!.AsArray())
                lessons.Add(l!.AsObject());

        using var gate = new SemaphoreSlim(6);
        var tasks = lessons.Select(async l =>
        {
            await gate.WaitAsync(cts.Token);
            try
            {
                var slug = l["slug"]!.GetValue<string>();
                var lj = await Http.GetStringAsync($"{BaseUrl}/api/courses/{CourseSlug}/lessons/{Uri.EscapeDataString(slug)}", cts.Token);
                var ld = JsonNode.Parse(lj)?["data"];
                l["files"] = ld?["files"]?.DeepClone() ?? new JsonArray();
                l["links"] = ld?["links"]?.DeepClone() ?? new JsonArray();
                if (ld?["content"] is JsonNode c) l["content"] = c.DeepClone();
            }
            catch (Exception ex)
            {
                Log.Write("Lesson fetch failed: " + ex.Message);
                l["files"] ??= new JsonArray();
                l["links"] ??= new JsonArray();
            }
            finally { gate.Release(); }
        });
        await Task.WhenAll(tasks);
        return data;
    }

    private static readonly string SiteCacheFile = Path.Combine(Paths.Cache, "site.json");

    /// <summary>Muallif, loyihalar va kurslar ro'yxati (sahifalar uchun).</summary>
    public async Task<JsonNode> GetSiteAsync()
    {
        if (File.Exists(SiteCacheFile) && DateTime.Now - File.GetLastWriteTime(SiteCacheFile) < TimeSpan.FromHours(6))
        {
            var cached = TryRead(SiteCacheFile);
            if (cached != null) return cached;
        }
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            async Task<JsonNode?> Get(string path) =>
                JsonNode.Parse(await Http.GetStringAsync(BaseUrl + path, cts.Token))?["data"];
            var settingsT = Get("/api/settings");
            var portfolioT = Get("/api/portfolio");
            var coursesT = Get("/api/courses?limit=50");
            await Task.WhenAll(settingsT, portfolioT, coursesT);
            var site = new JsonObject
            {
                ["settings"] = settingsT.Result?.DeepClone(),
                ["portfolio"] = portfolioT.Result?.DeepClone() ?? new JsonArray(),
                ["courses"] = coursesT.Result?["items"]?.DeepClone() ?? new JsonArray(),
            };
            await File.WriteAllTextAsync(SiteCacheFile, site.ToJsonString());
            return site;
        }
        catch (Exception ex)
        {
            Log.Write("Site fetch failed: " + ex.Message);
            return TryRead(SiteCacheFile)
                ?? TryRead(Path.Combine(Paths.WwwRoot, "site-snapshot.json"))
                ?? throw new Exception("Internet yo'q va saqlangan nusxa topilmadi.");
        }
    }

    private static readonly string AppsCacheFile = Path.Combine(Paths.Cache, "apps.json");

    /// <summary>Muallifning dasturlari ro'yxati (wmteam95.github.io/apps.json).</summary>
    public async Task<JsonNode> GetAppsAsync()
    {
        if (File.Exists(AppsCacheFile) && DateTime.Now - File.GetLastWriteTime(AppsCacheFile) < TimeSpan.FromHours(6))
        {
            var cached = TryRead(AppsCacheFile);
            if (cached is JsonArray) return cached;
        }
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            var json = await Http.GetStringAsync("https://wmteam95.github.io/apps.json", cts.Token);
            var node = JsonNode.Parse(json);
            if (node is not JsonArray) throw new Exception("apps.json ro'yxat emas");
            await File.WriteAllTextAsync(AppsCacheFile, node.ToJsonString());
            return node;
        }
        catch (Exception ex)
        {
            Log.Write("Apps fetch failed: " + ex.Message);
            return TryRead(AppsCacheFile)
                ?? TryRead(Path.Combine(Paths.WwwRoot, "apps-snapshot.json"))
                ?? new JsonArray();
        }
    }

    /// <summary>Faqat umaxmudov.uz dagi fayllarga ruxsat.</summary>
    public static Uri ValidateSiteUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps ||
            !(u.Host == SiteHost || u.Host.EndsWith("." + SiteHost)))
            throw new Exception("Ruxsat etilmagan manzil: " + url);
        return u;
    }

    /// <summary>Faylni keshga yuklab, lokal yo'lini qaytaradi.</summary>
    public async Task<string> DownloadAsync(string url, string name)
    {
        var u = ValidateSiteUrl(url);
        var hash = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(u.AbsoluteUri)))[..12];
        var safe = string.Concat(name.Split(Path.GetInvalidFileNameChars()));
        var dir = Path.Combine(Paths.FileCache, hash);
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, safe);
        if (File.Exists(path) && new FileInfo(path).Length > 0) return path;

        var tmp = path + ".part";
        using (var resp = await Http.GetAsync(u, HttpCompletionOption.ResponseHeadersRead))
        {
            resp.EnsureSuccessStatusCode();
            await using var fs = File.Create(tmp);
            await resp.Content.CopyToAsync(fs);
        }
        File.Move(tmp, path, true);
        return path;
    }

    public async Task<string> GetTextAsync(string url, string name)
    {
        var path = await DownloadAsync(url, name);
        return DecodeText(await File.ReadAllBytesAsync(path));
    }

    /// <summary>UTF-8 (BOM bilan/siz), UTF-16 LE/BE; UTF-8 bo'lmasa — Windows-1251/1252 emas, Latin-1 sifatida.</summary>
    public static string DecodeText(byte[] bytes)
    {
        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE) return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
        if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
        if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF) return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        try { return new UTF8Encoding(false, true).GetString(bytes); }
        catch (DecoderFallbackException) { return Encoding.Latin1.GetString(bytes); }
    }
}
