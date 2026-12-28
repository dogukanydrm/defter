using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Defter;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        using var instance = new Mutex(true, @"Local\DefterDesktopNotebook", out var first);
        if (!first) return;
        ApplicationConfiguration.Initialize();
        using var window = new Form {
            Text = "Defter", Width = 1320, Height = 860, MinimumSize = new Size(400, 520),
            StartPosition = FormStartPosition.CenterScreen,
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath)
        };
        var view = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false };
        window.Controls.Add(view);
        window.Shown += async (_, _) =>
        {
            try
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "DefterDesktop", "Profile");
                var env = await CoreWebView2Environment.CreateAsync(null, profile);
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsSwipeNavigationEnabled = false;
                const string origin = "https://notebook.invalid/";
                core.SetVirtualHostNameToFolderMapping("notebook.invalid",
                    Path.Combine(AppContext.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.DenyCors);
                core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(origin, StringComparison.Ordinal);
                core.NewWindowRequested += (_, e) => e.Handled = true;
                core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
                core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += (_, e) =>
                {
                    var uri = new Uri(e.Request.Uri);
                    if ((uri.Scheme == "http" || uri.Scheme == "https") &&
                        !e.Request.Uri.StartsWith(origin, StringComparison.Ordinal))
                        e.Response = env.CreateWebResourceResponse(null, 403, "Offline", "");
                };
                core.Navigate(origin + "index.html");
            }
            catch (Exception error)
            {
                MessageBox.Show(window, error.Message, "Defter", MessageBoxButtons.OK, MessageBoxIcon.Error);
                window.Close();
            }
        };
        Application.Run(window);
    }
}
