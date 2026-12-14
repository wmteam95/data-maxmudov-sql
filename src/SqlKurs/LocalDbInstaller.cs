using System.ComponentModel;
using System.Diagnostics;
using System.IO;

namespace SqlKurs;

/// <summary>Dastur bilan birga keladigan SqlLocalDB.msi ni o'rnatadi.</summary>
public static class LocalDbInstaller
{
    public static string MsiPath => Path.Combine(Paths.AppDir, "prereq", "SqlLocalDB.msi");

    public static async Task InstallAsync()
    {
        if (SqlService.IsLocalDbInstalled()) return;
        var msi = MsiPath;
        if (!File.Exists(msi))
        {
            // 1.2 dan boshlab LocalDB installer ichida emas — GitHub'dan yuklab olinadi
            msi = Path.Combine(Path.GetTempPath(), "DMSQL-update", "SqlLocalDB.msi");
            Directory.CreateDirectory(Path.GetDirectoryName(msi)!);
            if (!File.Exists(msi) || new FileInfo(msi).Length < 1_000_000)
            {
                var url = $"https://github.com/{UpdateService.Repo}/releases/latest/download/SqlLocalDB.msi";
                using var resp = await CourseService.Http.GetAsync(url, System.Net.Http.HttpCompletionOption.ResponseHeadersRead);
                if (!resp.IsSuccessStatusCode)
                    throw new Exception("LocalDB'ni yuklab bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.");
                await using var fs = File.Create(msi + ".part");
                await resp.Content.CopyToAsync(fs);
                fs.Close();
                File.Move(msi + ".part", msi, true);
            }
        }

        var psi = new ProcessStartInfo("msiexec.exe",
            $"/i \"{msi}\" /qb IACCEPTSQLLOCALDBLICENSETERMS=YES /norestart")
        {
            UseShellExecute = true,
            Verb = "runas", // administrator ruxsati
        };
        Process? p;
        try { p = Process.Start(psi); }
        catch (Win32Exception) { throw new Exception("O'rnatish bekor qilindi (administrator ruxsati berilmadi)."); }
        if (p == null) throw new Exception("msiexec ishga tushmadi.");
        await p.WaitForExitAsync();
        if (p.ExitCode != 0 && p.ExitCode != 3010)
            throw new Exception($"LocalDB o'rnatilmadi (kod {p.ExitCode}).");
        Log.Write("LocalDB installed, exit " + p.ExitCode);
    }
}
