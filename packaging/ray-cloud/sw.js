// Scope /ray-push/ only. Do not cache pages, handle fetches, or show chat content.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  const messages = new Map([
    ["complete", "Tugas di Ray VPS selesai."],
    ["approval", "Agen di Ray VPS perlu persetujuanmu."],
    ["input", "Agen di Ray VPS menunggu jawabanmu."],
    ["error", "Ada kendala pada tugas di Ray VPS."],
  ]);
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    // Some push services deliver an empty wake-up. Still show a visible alert.
  }
  const id = typeof payload?.id === "string" ? payload.id.slice(0, 128) : "";
  event.waitUntil(self.registration.showNotification("Ray Workbench", {
    body: messages.get(payload?.kind) || "Ada pembaruan di Ray VPS.",
    tag: "ray-vps-task-" + id,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const home = new URL("/", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => client.url === home);
    if (existing) return existing.focus();
    return self.clients.openWindow(home);
  })());
});
