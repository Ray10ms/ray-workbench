# Ray Workbench for Windows

A single-instance Windows host for the Ray Workbench web client. It uses WinForms and Microsoft Edge WebView2. There is no browser address bar. Links to external sites open in the default browser on a user gesture.

## Build for local use

Use 64-bit Windows with .NET Framework 4.8, PowerShell 7 and the Evergreen WebView2 Runtime. The tested Microsoft.Web.WebView2 NuGet package is 1.0.4402.50. Extract it to a local SDK directory. The build checks the Microsoft signatures on all three WebView2 libraries.

Prepare an application folder separate from the checkout. Place the Windows x64 T3 0.1.17 CLI distribution in it, including its native dependencies and resource monitor. Use the contents of the built `apps/web/dist` as its `client` directory. Keep the third-party notices. Place Node 26.15.1 as `node.exe` and the signed Windows Claude Code binary as `claude/claude.exe`, with its license. The launcher discovers Codex from the installed Windows app or PATH. Sign in to the provider CLIs separately.

From the repository root, run this command with your local paths.

```powershell
./packaging/ray-windows/build.ps1 -Sdk 'C:\dev\webview2-sdk' -Destination 'C:\dev\Ray Workbench'
```

Create a Desktop shortcut to the resulting `Ray Workbench.exe`. Keep the executable, `launch.cjs`, WebView2 libraries and server files together. If a sibling folder called `ray-workbench` is a Git checkout, it is used as the initial project.

## Runtime

The host starts or reuses the local server at `127.0.0.1:46492`. It stores the WebView2 profile separately from the existing server data under `%LOCALAPPDATA%\RayWorkbench`. When the local client reaches the pairing screen, the host asks the matching server for a single-use, two-minute grant. The client exchanges the URL fragment using the standard T3 authentication flow. The host does not expose that grant on a command line or print it in its diagnostic file.

Closing the window leaves the server running for active agents. After any running work finishes, run `.\node.exe .\launch.cjs stop` in the application directory to stop it. Launching the app starts it again.
