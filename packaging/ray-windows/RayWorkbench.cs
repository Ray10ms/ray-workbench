using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Ray Workbench")]
[assembly: AssemblyProduct("Ray Workbench")]
[assembly: AssemblyVersion("1.0.0.0")]

internal sealed class Workbench : Form
{
    const string Origin = "http://127.0.0.1:46492";
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Environment.GetFolderPath(
        Environment.SpecialFolder.LocalApplicationData), "RayWorkbench");
    static readonly Color Canvas = Color.FromArgb(30,30,30);
    readonly Panel cover = new Panel { Dock = DockStyle.Fill, BackColor = Canvas };
    readonly Label status = new Label { AutoSize = false, ForeColor = Color.Gainsboro,
        TextAlign = ContentAlignment.MiddleCenter, Height = 54 };
    readonly Button retry = new Button { Text = "Coba lagi", FlatStyle = FlatStyle.Flat,
        ForeColor = Color.White, BackColor = Color.FromArgb(0, 103, 168),
        Size = new Size(116, 34), Visible = false };
    WebView2 view;
    int generation, serverPid;
    bool pairing, pairedOnce, sessionSeen;
    string lastStatus;

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attr, ref int value, int size);

    [STAThread]
    static void Main()
    {
        bool created;
        using (var mutex = new Mutex(true, @"Local\RayWorkbench.Desktop.46492", out created))
        {
            if (!created)
            {
                var self = Process.GetCurrentProcess();
                foreach (var p in Process.GetProcessesByName(self.ProcessName))
                {
                    if (p.Id == self.Id || p.SessionId != self.SessionId) continue;
                    var hwnd = p.MainWindowHandle;
                    if (hwnd == IntPtr.Zero) continue;
                    if (IsIconic(hwnd)) ShowWindowAsync(hwnd, 9);
                    SetForegroundWindow(hwnd);
                    break;
                }
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Workbench());
        }
    }

    Workbench()
    {
        Text = "Ray Workbench";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize = new Size(690, 460);
        Size = new Size(Math.Min(1500, (int)(area.Width * 0.93)), Math.Min(980, (int)(area.Height * 0.93)));
        BackColor = Canvas;
        Font = new Font("Segoe UI", 10F);
        Controls.Add(cover);
        cover.Controls.Add(status);
        cover.Controls.Add(retry);
        cover.Resize += delegate { LayoutCover(); };
        LayoutCover();
        retry.FlatAppearance.BorderSize = 0;
        retry.Click += delegate { StartClient(); };
        Shown += delegate {
            int dark = 1;
            try { DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); } catch { }
            StartClient();
        };
        FormClosing += delegate { ++generation; };
    }

    void LayoutCover()
    {
        status.SetBounds(12, cover.Height / 2 - 38, Math.Max(0, cover.Width - 24), 54);
        retry.Location = new Point((cover.Width - retry.Width) / 2, cover.Height / 2 + 32);
    }

    // Only fixed lifecycle markers are recorded. URLs and CLI output never go to disk.
    void Mark(string stage)
    {
        if (stage == lastStatus) return;
        lastStatus = stage;
        try {
            Directory.CreateDirectory(State);
            File.WriteAllText(Path.Combine(State, "desktop.status"),
                DateTime.UtcNow.ToString("s") + "Z " + Process.GetCurrentProcess().Id + " " + stage);
        } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    void Loading(string message)
    {
        status.Text = message;
        retry.Visible = false;
        cover.Visible = true;
        cover.BringToFront();
    }

    void Failed(string stage, string message)
    {
        if (IsDisposed || Disposing) return;
        ++generation;
        Loading(message);
        retry.Visible = true;
        Mark(stage);
    }

    static string Run(string name, string arguments, int timeout)
    {
        var info = new ProcessStartInfo(Path.Combine(Home, name), arguments) {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Home,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (string key in new System.Collections.ArrayList(info.EnvironmentVariables.Keys))
            if (key.StartsWith("T3CODE_", StringComparison.OrdinalIgnoreCase) ||
                key.StartsWith("VITE_", StringComparison.OrdinalIgnoreCase)) info.EnvironmentVariables.Remove(key);
        using (var proc = Process.Start(info))
        {
            var output = proc.StandardOutput.ReadToEndAsync();
            var errors = proc.StandardError.ReadToEndAsync();
            if (!proc.WaitForExit(timeout))
            {
                try { proc.Kill(); } catch (InvalidOperationException) { }
                throw new TimeoutException();
            }
            if (proc.ExitCode != 0 || !Task.WaitAll(new Task[] { output, errors }, 4000))
                throw new InvalidOperationException();
            return output.Result.Trim();
        }
    }

    static int EnsureServer()
    {
        string ready = Run("node.exe", "launch.cjs ensure", 60000);
        int pid;
        if (!ready.StartsWith("READY ") || !int.TryParse(ready.Substring(6), out pid) || pid <= 0)
            throw new InvalidOperationException();
        VerifyServer(pid);
        return pid;
    }

    static void VerifyServer(int pid)
    {
        using (var p = Process.GetProcessById(pid))
            if (!String.Equals(p.MainModule.FileName, Path.Combine(Home, "t3.exe"), StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException();
    }

    static bool Local(Uri u)
    {
        return u != null && u.IsAbsoluteUri && u.UserInfo.Length == 0 &&
            String.Equals(u.GetLeftPart(UriPartial.Authority), Origin, StringComparison.OrdinalIgnoreCase);
    }

    static string NewPairingAddress(int pid)
    {
        VerifyServer(pid);
        string reply = Run("t3.exe", "pair --base-dir \"" + Path.Combine(State, "data") +
            "\" --ttl 2m --label \"Ray Workbench Desktop\"", 18000);
        const string prefix = "Pairing URL: ";
        foreach (var line in reply.Split('\n'))
        {
            if (!line.StartsWith(prefix, StringComparison.Ordinal)) continue;
            Uri target;
            if (!Uri.TryCreate(line.Substring(prefix.Length).Trim(), UriKind.Absolute, out target) ||
                !Local(target)) break;
            var token = System.Web.HttpUtility.ParseQueryString(target.Fragment.TrimStart('#'))["token"]
                ?? System.Web.HttpUtility.ParseQueryString(target.Query)["token"];
            if (String.IsNullOrEmpty(token)) break;
            VerifyServer(pid);
            // T3 exchanges this short-lived grant itself and removes the fragment.
            return Origin + "/#token=" + Uri.EscapeDataString(token);
        }
        throw new InvalidOperationException();
    }

    async void StartClient()
    {
        int n = ++generation;
        pairing = pairedOnce = sessionSeen = false;
        Loading("Membuka Ray Workbench…");
        Mark("starting");
        if (view != null) { Controls.Remove(view); view.Dispose(); view = null; }
        try {
            serverPid = await Task.Run(() => EnsureServer());
        } catch {
            if (generation == n) Failed("server-error", "Server lokal belum siap. Periksa apakah port 46492 dipakai aplikasi lain.");
            return;
        }
        if (generation != n) return;
        try {
            Mark("server-ready");
            var browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Canvas,
                AllowExternalDrop = false };
            view = browser;
            Controls.Add(browser);
            cover.BringToFront();
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(State, "WebView2"));
            if (generation != n) return;
            await browser.EnsureCoreWebView2Async(env);
            if (generation != n) return;
            var core = browser.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.NavigationStarting += (s, e) => {
                Uri dest;
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out dest) || !Local(dest)) {
                    e.Cancel = true;
                    if (e.IsUserInitiated) OpenExternal(dest);
                }
            };
            core.NewWindowRequested += (s, e) => {
                e.Handled = true;
                Uri dest;
                if (!e.IsUserInitiated || !Uri.TryCreate(e.Uri, UriKind.Absolute, out dest)) return;
                if (Local(dest)) core.Navigate(dest.AbsoluteUri);
                else OpenExternal(dest);
            };
            core.SourceChanged += (s, e) => {
                if (generation != n) return;
                Uri uri;
                if (Uri.TryCreate(core.Source, UriKind.Absolute, out uri) && Local(uri) &&
                    uri.AbsolutePath.TrimEnd('/') == "/pair") Pair(n);
            };
            core.WebResourceResponseReceived += (s, e) => {
                if (generation != n || e.Response.StatusCode < 200 || e.Response.StatusCode >= 300) return;
                Uri url;
                if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out url) || !Local(url)) return;
                if (url.AbsolutePath == "/api/auth/session") {
                    sessionSeen = true;
                    RevealAfterAuth(n);
                }
            };
            core.NavigationCompleted += (s, e) => {
                if (generation == n && !e.IsSuccess && !pairing &&
                    e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    Failed("navigation-error", "Koneksi ke Ray Workbench terputus.");
            };
            core.ProcessFailed += (s, e) => {
                if (generation == n && (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited))
                    Failed("webview-closed", "Jendela aplikasi perlu dimuat ulang.");
            };
            Mark("opening");
            core.Navigate(Origin + "/");
            await Task.Delay(45000);
            if (generation == n && cover.Visible)
                Failed("timeout", "Aplikasi belum selesai dimuat. Coba sambungkan lagi.");
        } catch {
            if (generation == n) Failed("webview-error", "Gagal membuka jendela aplikasi. Periksa Microsoft Edge WebView2 Runtime.");
        }
    }

    async void Pair(int n)
    {
        if (pairing || generation != n) return;
        if (pairedOnce) {
            Failed("pairing-retry", "Sesi lokal sudah berakhir. Klik Coba lagi untuk menghubungkan ulang.");
            return;
        }
        pairing = pairedOnce = true;
        sessionSeen = false;
        Loading("Menyambungkan sesi lokal…");
        Mark("pairing");
        try {
            var address = await Task.Run(() => NewPairingAddress(serverPid));
            if (generation != n) return;
            pairing = false;
            view.CoreWebView2.Navigate(address);
        } catch {
            if (generation == n) Failed("pairing-error", "Sesi lokal belum tersambung. Coba lagi untuk memasangkan aplikasi secara otomatis.");
        }
    }

    async void RevealAfterAuth(int n)
    {
        await Task.Delay(650);
        if (generation != n || !sessionSeen || pairing || !cover.Visible) return;
        Uri url;
        if (!Uri.TryCreate(view.CoreWebView2.Source, UriKind.Absolute, out url) || !Local(url) ||
            url.AbsolutePath.TrimEnd('/') == "/pair" || url.Fragment.Contains("token=")) return;
        cover.Visible = false;
        view.Focus();
        Mark(pairedOnce ? "ready-paired" : "ready");
    }

    static void OpenExternal(Uri destination)
    {
        if (destination == null || (destination.Scheme != Uri.UriSchemeHttps &&
            destination.Scheme != Uri.UriSchemeHttp) || destination.UserInfo.Length != 0) return;
        try { Process.Start(new ProcessStartInfo(destination.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception) { }
    }
}
