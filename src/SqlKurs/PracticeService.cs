using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;

namespace SqlKurs;

/// <summary>
/// Mashqlar: shifrlangan masalalar paketini yuklash va o'quvchi so'rovini LocalDB'da tekshirish.
/// Har bir bajarish alohida tranzaksiyada: jadvallar yaratiladi, so'rov bajariladi, hammasi ROLLBACK qilinadi —
/// dm_mashq bazasida hech narsa qolmaydi va uni "buzib" bo'lmaydi.
/// </summary>
public sealed class PracticeService
{
    public const string Database = "dm_mashq";
    private const string RemoteUrl = "https://github.com/wmteam95/data-maxmudov-sql/releases/download/mashqlar/mashqlar.dmpack";
    private static readonly string CacheFile = Path.Combine(Paths.Data, "mashqlar.dmpack");
    private static readonly string BundledFile = Path.Combine(Paths.AppDir, "mashqlar.dmpack");

    private JsonObject? _pack;
    private readonly Dictionary<string, JsonObject> _byId = new();
    private readonly Dictionary<string, ResultSet> _expectedCache = new();
    private bool _dbReady;

    // ---------------- Paket ----------------

    private static JsonObject? Decrypt(byte[] data)
    {
        var key = PackKey.Get();
        if (key == null) return null;
        var magic = Encoding.ASCII.GetBytes("DMPK1");
        if (data.Length < 5 + 12 + 16 || !data.AsSpan(0, 5).SequenceEqual(magic)) return null;
        var nonce = data.AsSpan(5, 12);
        var tag = data.AsSpan(17, 16);
        var cipher = data.AsSpan(33);
        var plain = new byte[cipher.Length];
        using (var aes = new AesGcm(key, 16)) aes.Decrypt(nonce, cipher, tag, plain);
        using var gz = new GZipStream(new MemoryStream(plain), CompressionMode.Decompress);
        using var ms = new MemoryStream();
        gz.CopyTo(ms);
        return JsonNode.Parse(ms.ToArray()) as JsonObject;
    }

    private static JsonObject? TryLoad(string path)
    {
        try { return File.Exists(path) ? Decrypt(File.ReadAllBytes(path)) : null; }
        catch (Exception ex) { Log.Write("Practice pack load failed " + path + ": " + ex.Message); return null; }
    }

    private static string Ver(JsonObject? p) => p?["version"]?.GetValue<string>() ?? "";

    private void Use(JsonObject pack)
    {
        _pack = pack;
        _byId.Clear();
        _expectedCache.Clear();
        foreach (var n in pack["problems"]!.AsArray())
            if (n is JsonObject o) _byId[o["id"]!.GetValue<string>()] = o;
    }

    public async Task<object> GetPackAsync(bool refresh)
    {
        if (PackKey.Get() == null) throw new Exception("Bu versiyada mashqlar paketi yo'q.");
        if (_pack == null)
        {
            var cached = TryLoad(CacheFile);
            var bundled = TryLoad(BundledFile);
            var best = string.CompareOrdinal(Ver(cached), Ver(bundled)) >= 0 ? cached ?? bundled : bundled;
            if (best != null) Use(best);
        }

        var last = Settings.Get("practiceChecked");
        var due = refresh || _pack == null || !DateTime.TryParse(last, out var t) || DateTime.UtcNow - t > TimeSpan.FromHours(6);
        if (due)
        {
            try
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var bytes = await CourseService.Http.GetByteArrayAsync(RemoteUrl, cts.Token);
                var remote = Decrypt(bytes);
                Settings.Set("practiceChecked", DateTime.UtcNow.ToString("o"));
                if (remote != null && string.CompareOrdinal(Ver(remote), Ver(_pack)) > 0)
                {
                    File.WriteAllBytes(CacheFile, bytes);
                    Use(remote);
                    Log.Write("Practice pack updated: " + Ver(remote));
                }
            }
            catch (Exception ex) { Log.Write("Practice pack download skipped: " + ex.Message); }
        }
        if (_pack == null) throw new Exception("Masalalarni yuklab bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.");

        // Yashirin datasetlar UI'ga berilmaydi
        var pub = new JsonArray();
        foreach (var p in _byId.Values.OrderBy(o => o["no"]!.GetValue<int>()))
        {
            var c = (JsonObject)p.DeepClone();
            c.Remove("hidden");
            pub.Add(c);
        }
        return new JsonObject
        {
            ["version"] = Ver(_pack),
            ["license"] = _pack["license"]?.DeepClone(),
            ["tags"] = _pack["tags"]?.DeepClone(),
            ["lessonLinks"] = _pack["lessonLinks"]?.DeepClone(),
            ["problems"] = pub,
        };
    }

    // ---------------- Bajarish ----------------

    private async Task EnsureDbAsync(string server)
    {
        if (_dbReady) return;
        await using var c = new SqlConnection(SqlService.ConnStringFor(server, "master"));
        await c.OpenAsync();
        await using var cmd = new SqlCommand($"IF DB_ID(N'{Database}') IS NULL CREATE DATABASE [{Database}];", c) { CommandTimeout = 60 };
        await cmd.ExecuteNonQueryAsync();
        _dbReady = true;
    }

    private JsonObject Problem(string id) => _byId.TryGetValue(id, out var p) ? p : throw new Exception("Masala topilmadi: " + id);

    private static string Q(string name) => "[" + name.Replace("]", "]]") + "]";

    private static async Task SetupAsync(SqlConnection c, SqlTransaction tx, JsonObject p, bool hidden)
    {
        var tables = p["tables"]!.AsObject();
        var hid = hidden ? p["hidden"]?.AsObject() : null;
        foreach (var (name, tn) in tables)
        {
            var t = tn!.AsObject();
            var cols = t["columns"]!.AsArray().Select(x => (Name: x![0]!.GetValue<string>(), Type: x[1]!.GetValue<string>())).ToList();
            var ddl = $"DROP TABLE IF EXISTS dbo.{Q(name)}; CREATE TABLE dbo.{Q(name)} ({string.Join(", ", cols.Select(x => $"{Q(x.Name)} {x.Type}"))});";
            await using (var cmd = new SqlCommand(ddl, c, tx)) await cmd.ExecuteNonQueryAsync();

            var rows = (hid?[name] ?? t["rows"])!.AsArray();
            if (rows.Count == 0) continue;
            var sb = new StringBuilder($"INSERT INTO dbo.{Q(name)} ({string.Join(", ", cols.Select(x => Q(x.Name)))}) VALUES ");
            await using var ins = new SqlCommand { Connection = c, Transaction = tx };
            int pi = 0;
            for (int r = 0; r < rows.Count; r++)
            {
                var row = rows[r]!.AsArray();
                sb.Append(r == 0 ? "(" : ", (");
                for (int i = 0; i < cols.Count; i++)
                {
                    var pn = "@p" + pi++;
                    sb.Append(i == 0 ? pn : ", " + pn);
                    ins.Parameters.AddWithValue(pn, JsonToClr(row[i]));
                }
                sb.Append(')');
            }
            ins.CommandText = sb.ToString();
            await ins.ExecuteNonQueryAsync();
        }
    }

    private static object JsonToClr(JsonNode? n)
    {
        if (n is not JsonValue v) return DBNull.Value;
        if (v.TryGetValue<long>(out var l)) return l;
        if (v.TryGetValue<double>(out var d)) return (decimal)d;
        if (v.TryGetValue<bool>(out var b)) return b;
        return v.GetValue<string>();
    }

    private sealed record RunOut(ResultSet? Set, List<Message> Messages);

    /// <summary>Masala jadvallarini yaratib, skriptni bajaradi va hammasini bekor qiladi. Oxirgi natija jadvali qaytariladi.</summary>
    private async Task<RunOut> RunAsync(string server, JsonObject p, bool hidden, string script)
    {
        var messages = new List<Message>();
        ResultSet? last = null;
        await using var c = new SqlConnection(SqlService.ConnStringFor(server, Database));
        await c.OpenAsync();
        var tx = c.BeginTransaction();
        try
        {
            await SetupAsync(c, tx, p, hidden);
            foreach (var (sql, start, _) in SqlService.SplitBatches(script))
            {
                if (string.IsNullOrWhiteSpace(sql)) continue;
                try
                {
                    await using var cmd = new SqlCommand(sql, c, tx) { CommandTimeout = 20 };
                    await using var r = await cmd.ExecuteReaderAsync();
                    do { if (r.FieldCount > 0) last = SqlService.ReadSet(r, 2000); } while (await r.NextResultAsync());
                }
                catch (InvalidOperationException ex)
                {
                    messages.Add(new Message("error", "Mashqda tranzaksiya buyruqlari (BEGIN TRAN, COMMIT, ROLLBACK) ishlatilmaydi.\n" + ex.Message));
                    break;
                }
                catch (SqlException ex)
                {
                    foreach (SqlError err in ex.Errors)
                    {
                        var line = start + Math.Max(err.LineNumber, 1);
                        messages.Add(new Message("error", $"Msg {err.Number}, Level {err.Class}, State {err.State}, Line {line}\n{err.Message}", line));
                    }
                    break;
                }
                if (c.State != System.Data.ConnectionState.Open) break;
            }
        }
        finally
        {
            try { tx.Rollback(); } catch { /* o'quvchi o'zi COMMIT/ROLLBACK qilgan bo'lishi mumkin */ }
            tx.Dispose();
        }
        return new RunOut(last, messages);
    }

    public async Task<object> ExpectedAsync(string server, string id)
    {
        if (_expectedCache.TryGetValue(id, out var cached)) return cached;
        await EnsureDbAsync(server);
        var p = Problem(id);
        var r = await RunAsync(server, p, false, p["solution"]!.GetValue<string>());
        if (r.Set == null) throw new Exception("Kutilgan natijani hisoblab bo'lmadi: " + string.Join(" ", r.Messages.Select(m => m.Text)));
        _expectedCache[id] = r.Set;
        return r.Set;
    }

    public async Task<object> RunAsync(string server, string id, string sql, bool check)
    {
        await EnsureDbAsync(server);
        var p = Problem(id);
        var sw = Stopwatch.StartNew();
        var mine = await RunAsync(server, p, false, sql);
        var elapsed = sw.ElapsedMilliseconds;
        var sets = mine.Set != null ? new List<ResultSet> { mine.Set } : new List<ResultSet>();
        var messages = new List<Message>(mine.Messages);
        if (mine.Set != null && !messages.Any(m => m.Kind == "error")) messages.Add(new Message("info", $"({mine.Set.RowCount} rows affected)"));

        object? checkData = null;
        if (check && !messages.Any(m => m.Kind == "error"))
        {
            var solution = p["solution"]!.GetValue<string>();
            var expected = (ResultSet)await ExpectedAsync(server, id);
            var hidExp = await RunAsync(server, p, true, solution);
            var hidGot = await RunAsync(server, p, true, sql);
            checkData = new
            {
                expected,
                hiddenExpected = hidExp.Set,
                hiddenGot = hidGot.Set,
                hiddenError = hidGot.Messages.FirstOrDefault(m => m.Kind == "error")?.Text,
            };
        }
        return new { resultSets = sets, messages, elapsedMs = elapsed, check = checkData };
    }
}
