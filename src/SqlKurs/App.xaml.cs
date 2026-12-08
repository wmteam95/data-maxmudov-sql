using System.Windows;
using System.Windows.Threading;

namespace SqlKurs;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        DispatcherUnhandledException += OnUnhandled;
        base.OnStartup(e);
    }

    private void OnUnhandled(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        Log.Write("Unhandled: " + e.Exception);
        MessageBox.Show("Kutilmagan xato yuz berdi:\n\n" + e.Exception.Message,
            "SQL kursi", MessageBoxButton.OK, MessageBoxImage.Error);
        e.Handled = true;
    }
}
