/* DVNS Forum: shows the notices on the phone. It keeps no page and no text. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, url, tag, count } = event.data.json();
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, { body, tag, renotify: true, lang: "it", icon: "/forum/icone/192.png", badge: "/forum/icone/segno.png", data: { url } }),
    count && self.navigator.setAppBadge?.(count),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url);
  })());
});
