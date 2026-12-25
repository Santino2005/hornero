// Solo notificaciones: sin caché ni manejo de fetch.
self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* Un aviso sin datos usa el texto por defecto. */ }
  event.waitUntil(self.registration.showNotification(message.title || "Hornero", {
    body: message.body || "Tu práctica de hoy te espera.",
    icon: "/icon-192.png",
    tag: "practica",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = pages.find((page) => new URL(page.url).pathname === "/practica");
    await (open ? open.focus() : self.clients.openWindow("/practica"));
  })());
});
