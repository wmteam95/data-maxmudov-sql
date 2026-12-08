using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace SqlKurs;

public partial class MainWindow : Window
{
    // Virtual host: UI fayllari shu manzil orqali ochiladi (internetga chiqmaydi).
    // YouTube embed to'g'ri ishlashi uchun https origin kerak.
    private const string AppHost = "sqlkurs.umaxmudov.uz";
    private readonly Bridge _bridge;

    public MainWindow()
    {
        InitializeComponent();
        _bridge = new Bridge(this);
        Loaded += async (_, _) => await InitAsync();
    }

    private async Task InitAsync()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Paths.WebViewData);
            await Web.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            var res = MessageBox.Show(
                "Dastur ishlashi uchun Microsoft Edge WebView2 Runtime kerak.\n\nHozir yuklab olish sahifasini ochaymi?",
                "SQL kursi", MessageBoxButton.YesNo, MessageBoxImage.Warning);
            if (res == MessageBoxResult.Yes)
                Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/") { UseShellExecute = true });
            Close();
            return;
        }

        var core = Web.CoreWebView2;
        core.SetVirtualHostNameToFolderMapping(AppHost, Paths.WwwRoot, CoreWebView2HostResourceAccessKind.Allow);
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = true;
#if DEBUG
        core.Settings.AreDevToolsEnabled = true;
#else
        core.Settings.AreDevToolsEnabled = false;
#endif

        core.WebMessageReceived += OnWebMessage;

        // Yangi oyna (masalan, YouTube'da ochish) — tizim brauzerida
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            OpenExternal(e.Uri);
        };
        // Dastur sahifasidan boshqa joyga o'tishga yo'l qo'ymaymiz
        core.NavigationStarting += (_, e) =>
        {
            if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && u.Host != AppHost)
            {
                e.Cancel = true;
                OpenExternal(e.Uri);
            }
        };
        core.NavigationCompleted += (_, _) => LoadingText.Visibility = Visibility.Collapsed;

        core.Navigate($"https://{AppHost}/index.html");
    }

    private static void OpenExternal(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var u) && (u.Scheme == "https" || u.Scheme == "http"))
        {
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch { /* */ }
        }
    }

    private async void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // Faqat o'z sahifamizdan kelgan xabarlar
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) || src.Host != AppHost) return;

        JsonNode? msg;
        try { msg = JsonNode.Parse(e.WebMessageAsJson); }
        catch { return; }
        var id = msg?["id"]?.GetValue<int>() ?? 0;
        var cmd = msg?["cmd"]?.GetValue<string>() ?? "";

        string reply;
        try
        {
            var result = await _bridge.HandleAsync(cmd, msg?["args"]);
            reply = JsonSerializer.Serialize(new { id, ok = true, result }, Bridge.Json);
        }
        catch (Exception ex)
        {
            Log.Write($"{cmd} failed: {ex}");
            reply = JsonSerializer.Serialize(new { id, ok = false, error = ex.Message }, Bridge.Json);
        }

        try { Web.CoreWebView2?.PostWebMessageAsJson(reply); }
        catch { /* oyna yopilgan bo'lishi mumkin */ }
    }
}
