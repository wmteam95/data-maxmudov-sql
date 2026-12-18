namespace SqlKurs;

/// <summary>
/// Mashqlar paketining kaliti. Haqiqiy qiymat build paytida yopiq repodan olinib,
/// PackKey.g.cs fayliga yoziladi (ochiq repoga tushmaydi). Kalit bo'lmasa — Mashqlar o'chiq.
/// </summary>
internal static partial class PackKey
{
    static partial void Load(ref string key);

    public static byte[]? Get()
    {
        var k = "";
        Load(ref k);
        if (string.IsNullOrWhiteSpace(k)) return null;
        try { var b = Convert.FromBase64String(k.Trim()); return b.Length == 32 ? b : null; } catch { return null; }
    }
}
