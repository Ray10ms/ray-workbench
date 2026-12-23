// Loaded only by the VPS client. The worker handles push, never Workbench page requests.
(() => {
  const scope = "/ray-push/";
  const footer = '[data-slot="sidebar-footer"][class~="@container"]';
  const supported = window.isSecureContext && "serviceWorker" in navigator &&
    "Notification" in window && "PushManager" in window;
  const style = document.createElement("style");
  style.textContent = `
    .ray-notify button {display:flex;align-items:center;gap:9px;min-height:38px;width:100%;
      padding:6px 9px;border-radius:7px;color:inherit;background:none;border:none;
      font:inherit;font-size:13px;letter-spacing:normal;cursor:pointer;text-align:left}
    .ray-notify button:hover,.ray-notify button:focus-visible {
      background:color-mix(in srgb,currentColor 8%,transparent)}
    .ray-notify button:disabled {cursor:default;opacity:.7}
    .ray-notify svg {width:16px;height:16px;flex:none}
    .ray-notify span {margin-left:auto;font-size:12px;opacity:.85}
    .ray-notify small {display:block;padding:0 9px 6px;font-size:12px;line-height:1.45;
      overflow-wrap:anywhere;white-space:normal}
    .ray-notify small:empty {display:none}
    @media(pointer:coarse){.ray-notify button{min-height:44px;font-size:14px}}
  `;
  document.head.append(style);

  let subscription = null;
  let busy = true;
  let status = "";
  function render() {
    for (const section of document.querySelectorAll(".ray-notify")) {
      const button = section.querySelector("button");
      button.disabled = busy || !supported;
      button.setAttribute("aria-pressed", String(!!subscription));
      section.querySelector("span").textContent = busy ? "…" : subscription ? "Matikan" : "Aktifkan";
      section.querySelector("small").textContent = status;
    }
  }

  async function api(path, body) {
    const res = await fetch(scope + path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error("Push service unavailable");
    const data = await res.json();
    if (body && data.ok !== true) throw new Error("Push registration failed");
    return data;
  }

  async function register() {
    const reg = await navigator.serviceWorker.register(scope + "sw.js", { scope });
    // navigator.serviceWorker.ready would wait forever on pages outside our narrow scope.
    if (!reg.active) {
      const worker = reg.installing || reg.waiting;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(reject), 12000);
        function finish(done) {
          clearTimeout(timer);
          worker?.removeEventListener("statechange", check);
          done();
        }
        function check() {
          if (!worker || worker.state === "redundant") finish(reject);
          else if (worker.state === "activated") finish(resolve);
        }
        worker?.addEventListener("statechange", check);
        check();
      });
    }
    return reg;
  }

  async function enable() {
    if (await Notification.requestPermission() !== "granted") {
      status = "Izinkan notifikasi situs ini di Chrome dan di pengaturan Android, lalu coba lagi.";
      return;
    }
    const { publicKey } = await api("key");
    const reg = await register();
    const key = atob(publicKey.replace(/-/g, "+").replace(/_/g, "/"));
    const candidate = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(key, (c) => c.charCodeAt(0)),
    });
    try {
      await api("subscribe", candidate.toJSON());
    } catch (error) {
      await candidate.unsubscribe().catch(() => {});
      throw error;
    }
    subscription = candidate;
    status = "Notifikasi aktif untuk tugas di Ray VPS.";
    try {
      await reg.showNotification("Ray Workbench", {
        body: "Notifikasi tugas Ray VPS sudah aktif di perangkat ini.",
        tag: "ray-vps-enabled",
      });
    } catch {
      status = "Terdaftar. Periksa izin notifikasi Chrome di pengaturan Android.";
    }
  }

  async function toggle() {
    if (busy || !supported) return;
    busy = true;
    status = "";
    render();
    try {
      if (subscription) {
        await api("unsubscribe", { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
        subscription = null;
        status = "Notifikasi Ray VPS dimatikan di perangkat ini.";
      } else {
        await enable();
      }
    } catch {
      status = "Pengaturan gagal disimpan. Periksa koneksi Tailscale dan sesi Workbench, lalu coba lagi.";
    } finally {
      busy = false;
      render();
    }
  }

  function install(parent) {
    if (parent.querySelector(".ray-notify")) return;
    const section = document.createElement("div");
    section.className = "ray-notify";
    section.innerHTML = `
      <button type="button" aria-label="Notifikasi Ray VPS">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
          stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 21h4"/>
        </svg>
        Notifikasi VPS<span></span>
      </button>
      <small role="status"></small>`;
    section.querySelector("button").addEventListener("click", toggle);
    parent.prepend(section);
    render();
  }
  document.querySelectorAll(footer).forEach(install);
  // The mobile drawer unmounts between visits.
  new MutationObserver((changes) => {
    for (const change of changes) for (const el of change.addedNodes) {
      if (el.nodeType !== 1) continue;
      if (el.matches(footer)) install(el);
      else if (el.childElementCount) el.querySelectorAll(footer).forEach(install);
    }
  }).observe(document.body, { childList: true, subtree: true });

  async function restore() {
    try {
      if (!supported) {
        status = "Buka Workbench di Chrome Android melalui HTTPS untuk memakai notifikasi.";
      } else if (Notification.permission === "granted") {
        const reg = await navigator.serviceWorker.getRegistration(scope);
        if (reg?.scope === new URL(scope, location.origin).href) {
          subscription = await reg.pushManager.getSubscription();
        }
      }
    } catch {
      status = "Status notifikasi belum bisa dibaca. Muat ulang halaman.";
    } finally {
      busy = false;
      render();
    }
  }
  void restore();
})();
