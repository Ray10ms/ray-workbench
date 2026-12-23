"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const net = require("node:net");

const host = "127.0.0.1";
const port = 46492;
const origin = "http://" + host + ":" + port;
const data = path.join(process.env.LOCALAPPDATA, "RayWorkbench", "data");
const stateFile = path.join(data, "userdata", "server-runtime.json");
const server = path.join(__dirname, "t3.exe");
const project = path.resolve(__dirname, "..", "ray-workbench");
const shell = path.join(
  process.env.SystemRoot,
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

function powershell(code) {
  return execFileSync(shell, ["-NoLogo", "-NonInteractive", "-NoProfile", "-Command", code], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, RAY_SERVER_PATH: server },
    timeout: 18000,
  }).trim();
}

function current() {
  if (!fs.existsSync(stateFile)) return null;
  const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  if (
    state.origin !== origin ||
    state.host !== host ||
    state.port !== port ||
    !Number.isSafeInteger(state.pid) ||
    state.pid <= 0
  )
    return null;
  const file = powershell(
    "(Get-Process -Id " + state.pid + " -ErrorAction SilentlyContinue).Path; exit 0",
  );
  return file.toLowerCase() === server.toLowerCase() ? state : null;
}

async function healthy() {
  try {
    const response = await fetch(origin + "/", {
      redirect: "error",
      signal: AbortSignal.timeout(2400),
    });
    return response.ok && (await response.text()).includes("<title>Ray Workbench");
  } catch {
    return false;
  }
}

function providerEnv() {
  const env = { ...process.env };
  const app = powershell(
    "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation; exit 0",
  );
  const codex = app && path.join(app, "app", "resources", "codex.exe");
  const folders = [path.join(__dirname, "claude"), __dirname];
  if (codex && fs.existsSync(codex)) folders.push(path.dirname(codex));
  const key = Object.keys(env).find((k) => k.toLowerCase() === "path") || "Path";
  env[key] = folders.join(";") + ";" + env[key];
  for (const name of Object.keys(env)) {
    if (
      /^(T3CODE_|VITE_|CODEX_THREAD_ID$|CODEX_INTERNAL_ORIGINATOR_OVERRIDE$|CLAUDECODE$)/i.test(
        name,
      )
    )
      delete env[name];
  }
  return env;
}

// An app-server restart can also end the user's sync process. Only resume
// installed startup entries; each helper holds its own single-instance lock.
function resumeHelper(folder, name, shortcut, argument = "") {
  const state = path.dirname(data);
  const directory = path.join(state, folder);
  const script = path.join(directory, name);
  if (!fs.existsSync(script) || fs.existsSync(path.join(directory, "pause"))) return;
  try {
    const python = powershell(
      `$p = Join-Path ([Environment]::GetFolderPath('Startup')) 'Ray Workbench - ${shortcut}.lnk'; ` +
        "if (Test-Path -LiteralPath $p) { " +
        "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($p); " +
        `if ($s.Arguments -eq ('-I "' + (Join-Path $env:LOCALAPPDATA 'RayWorkbench\\${folder}\\${name}') + '"${argument ? " " + argument : ""}')) { $s.TargetPath } }`,
    );
    if (!path.isAbsolute(python) || path.basename(python).toLowerCase() !== "pythonw.exe") return;
    const sync = spawn(python, argument ? ["-I", script, argument] : ["-I", script], {
      cwd: directory,
      detached: true,
      windowsHide: true,
      stdio: "ignore",
    });
    sync.on("error", () => {});
    sync.unref();
  } catch {
    // The local UI stays available even if a helper is not installed.
  }
}

async function checkPort() {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", () => reject(Error("Port lokal 46492 sudah dipakai aplikasi lain.")));
    probe.listen(port, host, () => probe.close(resolve));
  });
}

async function main() {
  const command = process.argv[2] || "start";
  if (command === "start") {
    const app = spawn(path.join(__dirname, "Ray Workbench.exe"), [], {
      detached: true,
      stdio: "ignore",
    });
    app.unref();
    return;
  }
  if (!["ensure", "check", "stop"].includes(command)) throw Error("Perintah tidak dikenal.");
  const state = current();
  if (command === "stop") {
    if (!state) return console.log("Ray Workbench sudah berhenti.");
    powershell(
      "$p=Get-Process -Id " +
        state.pid +
        " -ErrorAction Stop; if ($p.Path -ne $env:RAY_SERVER_PATH) { exit 1 }; Stop-Process -InputObject $p -ErrorAction Stop",
    );
    return console.log("Server Ray Workbench sudah dihentikan.");
  }
  if (command === "ensure") {
    resumeHelper("Monitor", "mirror.py", "Sinkronisasi Laptop", "--loop");
    resumeHelper("Live", "live.py", "Koneksi VPS");
    resumeHelper("Share", "share.py", "Ray Cloud", "--loop");
  }
  if (state && (await healthy())) return console.log("READY " + state.pid);
  if (command === "check") throw Error("Ray Workbench belum aktif.");
  let child;
  if (!state) {
    fs.mkdirSync(data, { recursive: true });
    await checkPort();
    const cwd = fs.existsSync(path.join(project, ".git")) ? project : __dirname;
    const args = ["--no-browser", "--host", host, "--port", String(port), "--base-dir", data];
    if (cwd === project) args.push("--auto-bootstrap-project-from-cwd");
    child = spawn(server, args, {
      env: providerEnv(),
      cwd,
      detached: true,
      windowsHide: true,
      stdio: "ignore",
    });
    child.unref();
  }
  const pid = state ? state.pid : child.pid;
  for (let i = 0; i < 70; ++i) {
    await sleep(450);
    if (child && child.exitCode !== null) break;
    if ((await healthy()) && current()?.pid === pid) return console.log("READY " + pid);
  }
  throw Error("Server tidak merespons.");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
