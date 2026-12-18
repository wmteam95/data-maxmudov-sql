using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.Win32;

namespace SqlKurs;

public sealed record ColumnInfo(string Name, string Type, bool Numeric);
public sealed record ResultSet(List<ColumnInfo> Columns, List<object?[]> Rows, int RowCount, bool Truncated);
public sealed record Message(string Kind, string Text, int? Line = null);
public sealed record ExecResult(List<ResultSet> ResultSets, List<Message> Messages, string? Database, long ElapsedMs, bool Cancelled);

/// <summary>SQL Server bilan ishlash: ulanish, query bajarish, obyektlar, .bak restore.</summary>
public sealed class SqlService
{
    public const string LocalDbServer = @"(localdb)\MSSQLLocalDB";
    private const int MaxRowsPerSet = 5000;

    private string? _server;
    private readonly Dictionary<string, Session> _sessions = new();
    private readonly object _gate = new();

    private sealed class Session
    {
        public required SqlConnection Conn;
        public readonly SemaphoreSlim Lock = new(1, 1);
        public SqlCommand? Current;
        public volatile bool CancelRequested;
    }

    public string? Server => _server;

    // ---------------- Topish va ulanish ----------------

    public static bool IsLocalDbInstalled()
    {
        try
        {
            using var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                .OpenSubKey(@"SOFTWARE\Microsoft\Microsoft SQL Server Local DB\Installed Versions");
            return k != null && k.GetSubKeyNames().Length > 0;
        }
        catch { return false; }
    }

    /// <summary>Kompyuterdagi SQL Server instance'lari (LocalDB + Express/Developer).</summary>
    public static List<string> DetectInstances()
    {
        var list = new List<string>();
        if (IsLocalDbInstalled()) list.Add(LocalDbServer);
        foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
        {
            try
            {
                using var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view)
                    .OpenSubKey(@"SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL");
                if (k == null) continue;
                foreach (var name in k.GetValueNames())
                {
                    var s = name.Equals("MSSQLSERVER", StringComparison.OrdinalIgnoreCase) ? "localhost" : @".\" + name;
                    if (!list.Contains(s, StringComparer.OrdinalIgnoreCase)) list.Add(s);
                }
            }
            catch { /* */ }
        }
        return list;
    }

    private static string ConnString(string server, string? database = null, int timeout = 15, bool pooling = true)
    {
        var b = new SqlConnectionStringBuilder
        {
            DataSource = server,
            IntegratedSecurity = true,
            TrustServerCertificate = true,
            Encrypt = SqlConnectionEncryptOption.Optional,
            ConnectTimeout = timeout,
            ApplicationName = "SQL kursi (uMaxmudov.uz)",
            InitialCatalog = database ?? "master",
            Pooling = pooling,
        };
        return b.ConnectionString;
    }

    public async Task<object> ConnectAsync(string? requested)
    {
        var instances = DetectInstances();
        var candidates = new List<string>();
        if (!string.IsNullOrWhiteSpace(requested)) candidates.Add(requested.Trim());
        else
        {
            var saved = Settings.Get("server");
            if (!string.IsNullOrWhiteSpace(saved)) candidates.Add(saved);
            candidates.AddRange(instances);
        }

        string? lastError = null;
        foreach (var server in candidates.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                // LocalDB birinchi marta ishga tushishi sekin bo'lishi mumkin
                var timeout = server.StartsWith("(localdb)", StringComparison.OrdinalIgnoreCase) ? 60 : 8;
                await using var c = new SqlConnection(ConnString(server, null, timeout));
                await c.OpenAsync();
                await using var cmd = new SqlCommand(
                    "SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(64)), CAST(SERVERPROPERTY('Edition') AS nvarchar(128))", c);
                await using var r = await cmd.ExecuteReaderAsync();
                await r.ReadAsync();
                var version = VersionName(r.GetString(0)) + " · " + r.GetString(1).Replace(" (64-bit)", "");
                lock (_gate)
                {
                    if (!string.Equals(_server, server, StringComparison.OrdinalIgnoreCase)) CloseAllSessions();
                    _server = server;
                }
                Settings.Set("server", server);
                Log.Write("Connected: " + server + " " + version);
                return new { connected = true, server, version, instances, localDbInstalled = IsLocalDbInstalled() };
            }
            catch (Exception ex)
            {
                lastError = $"{server}: {ex.Message}";
                Log.Write("Connect failed " + lastError);
            }
        }

        return new
        {
            connected = false,
            server = (string?)null,
            error = candidates.Count == 0 ? "Kompyuterda SQL Server topilmadi." : lastError,
            instances,
            localDbInstalled = IsLocalDbInstalled(),
        };
    }

    private static string VersionName(string productVersion)
    {
        var major = productVersion.Split('.')[0];
        return major switch
        {
            "17" => "SQL Server 2025",
            "16" => "SQL Server 2022",
            "15" => "SQL Server 2019",
            "14" => "SQL Server 2017",
            "13" => "SQL Server 2016",
            _ => "SQL Server " + productVersion,
        };
    }

    private string RequireServer() => _server ?? throw new Exception("SQL Server'ga ulanmagan.");

    private void CloseAllSessions()
    {
        foreach (var s in _sessions.Values)
        {
            try { s.Conn.Dispose(); } catch { /* */ }
        }
        _sessions.Clear();
    }

    private async Task<Session> GetSessionAsync(string id, string? initialDb)
    {
        Session? s;
        lock (_gate) _sessions.TryGetValue(id, out s);
        if (s != null && s.Conn.State == System.Data.ConnectionState.Open) return s;

        if (s != null) { try { s.Conn.Dispose(); } catch { /* */ } }
        // Har bir editor tab — alohida ulanish (USE, temp table, o'zgaruvchilar tabda saqlanadi)
        var conn = new SqlConnection(ConnString(RequireServer(), null, 30, pooling: false));
        conn.FireInfoMessageEventOnUserErrors = true;
        await conn.OpenAsync();
        if (!string.IsNullOrEmpty(initialDb))
        {
            try { conn.ChangeDatabase(initialDb); } catch { /* baza yo'q bo'lsa master'da qoladi */ }
        }
        s = new Session { Conn = conn };
        lock (_gate) _sessions[id] = s;
        return s;
    }

    public void CloseSession(string id)
    {
        lock (_gate)
        {
            if (_sessions.Remove(id, out var s))
            {
                try { s.Conn.Dispose(); } catch { /* */ }
            }
        }
    }

    public async Task<string> SetDatabaseAsync(string sessionId, string database)
    {
        var s = await GetSessionAsync(sessionId, database);
        await s.Lock.WaitAsync();
        try
        {
            if (!string.Equals(s.Conn.Database, database, StringComparison.OrdinalIgnoreCase))
                s.Conn.ChangeDatabase(database);
            return s.Conn.Database;
        }
        finally { s.Lock.Release(); }
    }

    // ---------------- Query bajarish ----------------

    private static readonly Regex GoLine = new(@"^[ \t]*GO(?:[ \t]+(\d+))?[ \t]*(?:--.*)?$",
        RegexOptions.IgnoreCase | RegexOptions.Multiline | RegexOptions.Compiled);

    /// <summary>Skriptni GO bo'yicha batch'larga ajratadi (SSMS kabi).</summary>
    public static List<(string Sql, int StartLine, int Repeat)> SplitBatches(string script)
    {
        var result = new List<(string, int, int)>();
        var lines = script.Replace("\r\n", "\n").Split('\n');
        var sb = new StringBuilder();
        int start = 0;
        bool inBlockComment = false;
        for (int i = 0; i < lines.Length; i++)
        {
            var line = lines[i];
            if (!inBlockComment)
            {
                var m = GoLine.Match(line);
                if (m.Success)
                {
                    var rep = m.Groups[1].Success ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 1;
                    if (sb.ToString().Trim().Length > 0) result.Add((sb.ToString(), start, Math.Clamp(rep, 1, 1000)));
                    sb.Clear();
                    start = i + 1;
                    continue;
                }
            }
            // /* ... */ izohlarini oddiy kuzatish (GO izoh ichida bo'lsa ajratmaslik uchun)
            int idx = 0;
            while (idx < line.Length)
            {
                if (!inBlockComment)
                {
                    var o = line.IndexOf("/*", idx, StringComparison.Ordinal);
                    var dash = line.IndexOf("--", idx, StringComparison.Ordinal);
                    if (o < 0 || (dash >= 0 && dash < o)) break;
                    inBlockComment = true; idx = o + 2;
                }
                else
                {
                    var c = line.IndexOf("*/", idx, StringComparison.Ordinal);
                    if (c < 0) break;
                    inBlockComment = false; idx = c + 2;
                }
            }
            sb.Append(line).Append('\n');
        }
        if (sb.ToString().Trim().Length > 0) result.Add((sb.ToString(), start, 1));
        return result;
    }

    public async Task<ExecResult> ExecuteAsync(string sessionId, string script, string? database)
    {
        var sw = Stopwatch.StartNew();
        var sets = new List<ResultSet>();
        var messages = new List<Message>();
        bool cancelled = false;

        Session s;
        try { s = await GetSessionAsync(sessionId, database); }
        catch (Exception ex)
        {
            messages.Add(new Message("error", "Ulanish xatosi: " + ex.Message));
            return new ExecResult(sets, messages, null, sw.ElapsedMilliseconds, false);
        }

        await s.Lock.WaitAsync();
        int batchStart = 0;
        void OnInfo(object? _, SqlInfoMessageEventArgs e)
        {
            foreach (SqlError err in e.Errors)
            {
                if (err.Class > 10)
                {
                    var line = batchStart + Math.Max(err.LineNumber, 1);
                    messages.Add(new Message("error",
                        $"Msg {err.Number}, Level {err.Class}, State {err.State}, Line {line}\n{err.Message}", line));
                }
                else
                {
                    messages.Add(new Message("info", err.Message));
                }
            }
        }
        s.Conn.InfoMessage += OnInfo;
        s.CancelRequested = false;
        try
        {
            foreach (var (sql, start, repeat) in SplitBatches(script))
            {
                batchStart = start;
                for (int rep = 0; rep < repeat && !cancelled; rep++)
                {
                    if (s.CancelRequested) { cancelled = true; break; }
                    await using var cmd = new SqlCommand(sql, s.Conn) { CommandTimeout = 0 };
                    cmd.StatementCompleted += (_, e) => messages.Add(new Message("info", $"({e.RecordCount} {(e.RecordCount == 1 ? "row" : "rows")} affected)"));
                    s.Current = cmd;
                    try
                    {
                        await using var reader = await cmd.ExecuteReaderAsync();
                        do
                        {
                            if (reader.FieldCount == 0) continue;
                            sets.Add(ReadSet(reader, s));
                        } while (await reader.NextResultAsync());
                    }
                    catch (SqlException ex) when (s.CancelRequested)
                    {
                        _ = ex;
                        cancelled = true;
                    }
                    catch (SqlException ex)
                    {
                        foreach (SqlError err in ex.Errors)
                        {
                            var line = start + Math.Max(err.LineNumber, 1);
                            messages.Add(new Message("error",
                                $"Msg {err.Number}, Level {err.Class}, State {err.State}, Line {line}\n{err.Message}", line));
                        }
                        if (s.Conn.State != System.Data.ConnectionState.Open) break;
                    }
                    catch (InvalidOperationException ex)
                    {
                        messages.Add(new Message("error", ex.Message));
                        break;
                    }
                    finally { s.Current = null; }
                }
                if (cancelled || s.Conn.State != System.Data.ConnectionState.Open) break;
            }
        }
        finally
        {
            s.Conn.InfoMessage -= OnInfo;
            s.Lock.Release();
        }

        string? db = null;
        if (s.Conn.State == System.Data.ConnectionState.Open) db = s.Conn.Database;
        else
        {
            CloseSession(sessionId);
            messages.Add(new Message("error", "Ulanish uzildi. Keyingi bajarishda qayta ulanadi."));
        }

        if (cancelled) messages.Add(new Message("error", "So'rov foydalanuvchi tomonidan to'xtatildi."));
        else if (!messages.Any(m => m.Kind == "error"))
            messages.Add(new Message("ok", $"Bajarildi: {DateTime.Now:HH:mm:ss} · {sw.ElapsedMilliseconds} ms"));

        return new ExecResult(sets, messages, db, sw.ElapsedMilliseconds, cancelled);
    }

    internal static ResultSet ReadSet(SqlDataReader reader, int maxRows = MaxRowsPerSet)
    {
        var cols = new List<ColumnInfo>();
        for (int i = 0; i < reader.FieldCount; i++)
        {
            var t = reader.GetDataTypeName(i).ToLowerInvariant();
            cols.Add(new ColumnInfo(reader.GetName(i), t, IsNumeric(t)));
        }
        var rows = new List<object?[]>();
        int count = 0;
        while (reader.Read())
        {
            count++;
            if (rows.Count >= maxRows) continue;
            var row = new object?[reader.FieldCount];
            for (int i = 0; i < reader.FieldCount; i++) row[i] = Format(reader, i, cols[i].Type);
            rows.Add(row);
        }
        return new ResultSet(cols, rows, count, count > rows.Count);
    }

    internal static string ConnStringFor(string server, string database) => ConnString(server, database);

    private static ResultSet ReadSet(SqlDataReader reader, Session s)
    {
        var cols = new List<ColumnInfo>();
        for (int i = 0; i < reader.FieldCount; i++)
        {
            var t = reader.GetDataTypeName(i).ToLowerInvariant();
            cols.Add(new ColumnInfo(reader.GetName(i), t, IsNumeric(t)));
        }
        var rows = new List<object?[]>();
        int count = 0;
        while (reader.Read())
        {
            if (s.CancelRequested) break;
            count++;
            if (rows.Count >= MaxRowsPerSet) continue;
            var row = new object?[reader.FieldCount];
            for (int i = 0; i < reader.FieldCount; i++)
                row[i] = Format(reader, i, cols[i].Type);
            rows.Add(row);
        }
        return new ResultSet(cols, rows, count, count > rows.Count);
    }

    private static bool IsNumeric(string t) => t is "int" or "bigint" or "smallint" or "tinyint" or "decimal" or "numeric"
        or "money" or "smallmoney" or "float" or "real";

    /// <summary>Qiymatni SSMS ko'rinishiga yaqin matnga aylantiradi.</summary>
    private static string? Format(SqlDataReader r, int i, string type)
    {
        if (r.IsDBNull(i)) return null;
        var v = r.GetValue(i);
        var ci = CultureInfo.InvariantCulture;
        return v switch
        {
            DateTime d when type == "date" => d.ToString("yyyy-MM-dd", ci),
            DateTime d when type == "smalldatetime" => d.ToString("yyyy-MM-dd HH:mm:ss", ci),
            DateTime d when type == "datetime" => d.ToString("yyyy-MM-dd HH:mm:ss.fff", ci),
            DateTime d => d.ToString("yyyy-MM-dd HH:mm:ss.fffffff", ci),
            DateTimeOffset o => o.ToString("yyyy-MM-dd HH:mm:ss.fffffff zzz", ci),
            TimeSpan ts => ts.ToString(@"hh\:mm\:ss\.fffffff", ci),
            bool b => b ? "1" : "0",
            byte[] bytes => "0x" + Convert.ToHexString(bytes.Length > 64 ? bytes[..64] : bytes) + (bytes.Length > 64 ? "…" : ""),
            decimal dec when type is "money" or "smallmoney" => dec.ToString("0.00", ci),
            decimal dec => dec.ToString(ci),
            double dbl => dbl.ToString("R", ci),
            float f => f.ToString("R", ci),
            Guid g => g.ToString().ToUpperInvariant(),
            IFormattable fm => fm.ToString(null, ci),
            _ => Convert.ToString(v, ci),
        };
    }

    public void Cancel(string sessionId)
    {
        Session? s;
        lock (_gate) _sessions.TryGetValue(sessionId, out s);
        if (s == null) return;
        s.CancelRequested = true;
        try { s.Current?.Cancel(); } catch { /* */ }
    }

    // ---------------- Metama'lumotlar ----------------

    private async Task<SqlConnection> OpenMetaAsync(string? database = null)
    {
        var c = new SqlConnection(ConnString(RequireServer(), database, 30));
        await c.OpenAsync();
        return c;
    }

    public async Task<List<string>> ListDatabasesAsync()
    {
        await using var c = await OpenMetaAsync();
        await using var cmd = new SqlCommand(
            "SELECT name FROM sys.databases WHERE state = 0 ORDER BY CASE WHEN database_id <= 4 THEN 1 ELSE 0 END, name", c);
        await using var r = await cmd.ExecuteReaderAsync();
        var list = new List<string>();
        while (await r.ReadAsync()) list.Add(r.GetString(0));
        return list;
    }

    public async Task<object> ListObjectsAsync(string database)
    {
        await using var c = await OpenMetaAsync(database);
        const string q = @"
SELECT s.name, t.name, c.name, ty.name, c.max_length, c.precision, c.scale
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id = t.schema_id
JOIN sys.columns c ON c.object_id = t.object_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE t.is_ms_shipped = 0
ORDER BY s.name, t.name, c.column_id;
SELECT s.name, v.name FROM sys.views v JOIN sys.schemas s ON s.schema_id = v.schema_id WHERE v.is_ms_shipped = 0 ORDER BY s.name, v.name;
SELECT s.name, p.name FROM sys.procedures p JOIN sys.schemas s ON s.schema_id = p.schema_id WHERE p.is_ms_shipped = 0 ORDER BY s.name, p.name;";
        await using var cmd = new SqlCommand(q, c);
        await using var r = await cmd.ExecuteReaderAsync();

        var tables = new List<(string schema, string name, List<object> cols)>();
        while (await r.ReadAsync())
        {
            var schema = r.GetString(0);
            var name = r.GetString(1);
            if (tables.Count == 0 || tables[^1].schema != schema || tables[^1].name != name)
                tables.Add((schema, name, new List<object>()));
            tables[^1].cols.Add(new { name = r.GetString(2), type = TypeText(r.GetString(3), r.GetInt16(4), r.GetByte(5), r.GetByte(6)) });
        }
        await r.NextResultAsync();
        var views = new List<object>();
        while (await r.ReadAsync()) views.Add(new { schema = r.GetString(0), name = r.GetString(1) });
        await r.NextResultAsync();
        var procs = new List<object>();
        while (await r.ReadAsync()) procs.Add(new { schema = r.GetString(0), name = r.GetString(1) });

        return new
        {
            tables = tables.Select(t => new { t.schema, t.name, columns = t.cols }),
            views,
            procedures = procs,
        };
    }

    /// <summary>Jadval, view yoki procedure uchun CREATE skripti (o'quv maqsadida, SSMS uslubida soddalashtirilgan).</summary>
    public async Task<string> ScriptObjectAsync(string database, string schema, string name)
    {
        await using var c = await OpenMetaAsync(database);
        var full = $"[{schema.Replace("]", "]]")}].[{name.Replace("]", "]]")}]";

        await using (var t = new SqlCommand("SELECT o.type, OBJECT_DEFINITION(o.object_id) FROM sys.objects o WHERE o.object_id = OBJECT_ID(@n)", c))
        {
            t.Parameters.AddWithValue("@n", full);
            await using var r = await t.ExecuteReaderAsync();
            if (!await r.ReadAsync()) throw new InvalidOperationException("Obyekt topilmadi: " + schema + "." + name);
            var type = r.GetString(0).Trim();
            if (type != "U")
            {
                var def = r.IsDBNull(1) ? null : r.GetString(1);
                return def == null ? "-- Bu obyektning matni shifrlangan yoki ko'rish huquqi yo'q." : def.Trim() + "\r\nGO\r\n";
            }
        }

        const string q = @"
SELECT c.name, ty.name, c.max_length, c.precision, c.scale, c.is_nullable, c.is_identity,
       CAST(ic.seed_value AS bigint), CAST(ic.increment_value AS bigint), dc.definition, cc.definition
FROM sys.columns c
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
LEFT JOIN sys.identity_columns ic ON ic.object_id = c.object_id AND ic.column_id = c.column_id
LEFT JOIN sys.default_constraints dc ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
LEFT JOIN sys.computed_columns cc ON cc.object_id = c.object_id AND cc.column_id = c.column_id
WHERE c.object_id = OBJECT_ID(@n)
ORDER BY c.column_id;
SELECT k.name, k.type, i.type_desc, col.name
FROM sys.key_constraints k
JOIN sys.indexes i ON i.object_id = k.parent_object_id AND i.index_id = k.unique_index_id
JOIN sys.index_columns icl ON icl.object_id = i.object_id AND icl.index_id = i.index_id
JOIN sys.columns col ON col.object_id = icl.object_id AND col.column_id = icl.column_id
WHERE k.parent_object_id = OBJECT_ID(@n)
ORDER BY k.type, k.name, icl.key_ordinal;
SELECT fk.name, pc.name, rs.name, rt.name, rc.name
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id
JOIN sys.tables rt ON rt.object_id = fkc.referenced_object_id
JOIN sys.schemas rs ON rs.schema_id = rt.schema_id
JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
WHERE fk.parent_object_id = OBJECT_ID(@n)
ORDER BY fk.name, fkc.constraint_column_id;";
        await using var cmd = new SqlCommand(q, c);
        cmd.Parameters.AddWithValue("@n", full);
        await using var rd = await cmd.ExecuteReaderAsync();

        var lines = new List<string>();
        while (await rd.ReadAsync())
        {
            var col = $"[{rd.GetString(0)}]";
            if (!rd.IsDBNull(10)) { lines.Add($"{col} AS {rd.GetString(10)}"); continue; }
            var sb = new StringBuilder($"{col} {TypeText(rd.GetString(1), rd.GetInt16(2), rd.GetByte(3), rd.GetByte(4))}");
            if (rd.GetBoolean(6)) sb.Append($" IDENTITY({(rd.IsDBNull(7) ? 1 : rd.GetInt64(7))},{(rd.IsDBNull(8) ? 1 : rd.GetInt64(8))})");
            sb.Append(rd.GetBoolean(5) ? " NULL" : " NOT NULL");
            if (!rd.IsDBNull(9)) sb.Append($" DEFAULT {rd.GetString(9)}");
            lines.Add(sb.ToString());
        }

        await rd.NextResultAsync();
        var keys = new List<(string name, string type, string idx, List<string> cols)>();
        while (await rd.ReadAsync())
        {
            var kn = rd.GetString(0);
            if (keys.Count == 0 || keys[^1].name != kn) keys.Add((kn, rd.GetString(1).Trim(), rd.GetString(2), new List<string>()));
            keys[^1].cols.Add($"[{rd.GetString(3)}]");
        }
        foreach (var k in keys)
            lines.Add($"CONSTRAINT [{k.name}] {(k.type == "PK" ? "PRIMARY KEY" : "UNIQUE")} {(k.idx == "CLUSTERED" ? "CLUSTERED" : "NONCLUSTERED")} ({string.Join(", ", k.cols)})");

        await rd.NextResultAsync();
        var fks = new List<(string name, List<string> cols, string refTable, List<string> refCols)>();
        while (await rd.ReadAsync())
        {
            var fn = rd.GetString(0);
            if (fks.Count == 0 || fks[^1].name != fn) fks.Add((fn, new List<string>(), $"[{rd.GetString(2)}].[{rd.GetString(3)}]", new List<string>()));
            fks[^1].cols.Add($"[{rd.GetString(1)}]");
            fks[^1].refCols.Add($"[{rd.GetString(4)}]");
        }
        foreach (var f in fks)
            lines.Add($"CONSTRAINT [{f.name}] FOREIGN KEY ({string.Join(", ", f.cols)}) REFERENCES {f.refTable} ({string.Join(", ", f.refCols)})");

        return $"CREATE TABLE {full} (\r\n    {string.Join(",\r\n    ", lines)}\r\n);\r\nGO\r\n";
    }

    private static string TypeText(string type, short maxLen, byte precision, byte scale) => type switch
    {
        "varchar" or "char" or "varbinary" or "binary" => $"{type}({(maxLen == -1 ? "max" : maxLen.ToString())})",
        "nvarchar" or "nchar" => $"{type}({(maxLen == -1 ? "max" : (maxLen / 2).ToString())})",
        "decimal" or "numeric" => $"{type}({precision},{scale})",
        _ => type,
    };

    // ---------------- .bak restore ----------------

    public async Task<object> RestoreAsync(string downloadedPath, string fileName, bool overwrite)
    {
        var server = RequireServer();
        // Fayl SQL Server xizmati o'qiy oladigan joyga ko'chiriladi
        string target;
        if (server.StartsWith("(localdb)", StringComparison.OrdinalIgnoreCase))
        {
            var dir = Path.Combine(Paths.Data, "backups");
            Directory.CreateDirectory(dir);
            target = Path.Combine(dir, fileName);
        }
        else
        {
            Directory.CreateDirectory(Paths.SharedBackups);
            target = Path.Combine(Paths.SharedBackups, fileName);
        }
        File.Copy(downloadedPath, target, true);
        TryGrantRead(target);

        await using var c = await OpenMetaAsync();

        // Backup ichidagi baza nomi
        string dbName;
        await using (var cmd = new SqlCommand("RESTORE HEADERONLY FROM DISK = @p", c) { CommandTimeout = 120 })
        {
            cmd.Parameters.AddWithValue("@p", target);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) throw new Exception("Backup fayl bo'sh yoki buzilgan.");
            dbName = r["DatabaseName"] as string ?? Path.GetFileNameWithoutExtension(fileName);
        }

        // Mavjudmi?
        await using (var cmd = new SqlCommand("SELECT DB_ID(@n)", c))
        {
            cmd.Parameters.AddWithValue("@n", dbName);
            var exists = await cmd.ExecuteScalarAsync() is not (null or DBNull);
            if (exists && !overwrite) return new { exists = true, database = dbName };
        }

        // Fayllar ro'yxati va papkalar
        var files = new List<(string logical, string type, string physical)>();
        await using (var cmd = new SqlCommand("RESTORE FILELISTONLY FROM DISK = @p", c) { CommandTimeout = 120 })
        {
            cmd.Parameters.AddWithValue("@p", target);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                files.Add(((string)r["LogicalName"], (string)r["Type"], (string)r["PhysicalName"]));
        }
        string dataDir, logDir;
        await using (var cmd = new SqlCommand(
            "SELECT CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS nvarchar(400)), CAST(SERVERPROPERTY('InstanceDefaultLogPath') AS nvarchar(400))", c))
        {
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            dataDir = r.IsDBNull(0) ? Path.Combine(Paths.Data, "databases") : r.GetString(0);
            logDir = r.IsDBNull(1) ? dataDir : r.GetString(1);
        }

        static string Q(string s) => s.Replace("'", "''");
        static string B(string s) => "[" + s.Replace("]", "]]") + "]";
        var moves = new List<string>();
        int n = 0;
        foreach (var f in files)
        {
            var ext = f.type == "L" ? "_log.ldf" : (n++ == 0 ? ".mdf" : $"_{n}.ndf");
            var dir = f.type == "L" ? logDir : dataDir;
            var phys = Path.Combine(dir, dbName + ext);
            moves.Add($"MOVE N'{Q(f.logical)}' TO N'{Q(phys)}'");
        }

        var sql = new StringBuilder();
        sql.Append($"IF DB_ID(N'{Q(dbName)}') IS NOT NULL ALTER DATABASE {B(dbName)} SET SINGLE_USER WITH ROLLBACK IMMEDIATE;\n");
        sql.Append($"RESTORE DATABASE {B(dbName)} FROM DISK = N'{Q(target)}' WITH REPLACE, RECOVERY");
        foreach (var m in moves) sql.Append(", ").Append(m);
        sql.Append(";\n");
        sql.Append($"ALTER DATABASE {B(dbName)} SET MULTI_USER;");

        var msgs = new List<string>();
        c.InfoMessage += (_, e) => msgs.Add(e.Message);
        await using (var cmd = new SqlCommand(sql.ToString(), c) { CommandTimeout = 600 })
        {
            await cmd.ExecuteNonQueryAsync();
        }
        Log.Write($"Restored {dbName} from {target}");
        return new { exists = false, database = dbName, messages = msgs };
    }

    private static void TryGrantRead(string path)
    {
        try
        {
            var fi = new FileInfo(path);
            var sec = fi.GetAccessControl();
            sec.AddAccessRule(new FileSystemAccessRule(
                new SecurityIdentifier(WellKnownSidType.WorldSid, null), FileSystemRights.Read, AccessControlType.Allow));
            fi.SetAccessControl(sec);
        }
        catch (Exception ex) { Log.Write("Grant read failed: " + ex.Message); }
    }
}
