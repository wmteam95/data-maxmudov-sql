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
        if (!File.Exists(MsiPath))
            throw new Exception("SqlLocalDB.msi topilmadi. Dasturni installer orqali qayta o'rnating yoki SQL Server Express'ni o'rnating.");

        var psi = new ProcessStartInfo("msiexec.exe",
            $"/i \"{MsiPath}\" /qb IACCEPTSQLLOCALDBLICENSETERMS=YES /norestart")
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
