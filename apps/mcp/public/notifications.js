// Shows the notifications that this site sends. Safari does that by itself and
// doesn't start this, so both read the same message: notify/notify.ts writes it.

self.addEventListener("push", (event) => {
  const { title, navigate, ...options } = event.data.json().notification;
  event.waitUntil(
    self.registration.showNotification(title, {
      ...options,
      icon: "/icon-192.png",
      data: { navigate },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const page = new URL(event.notification.data.navigate);
  // Only this site's own pages, whatever a message says.
  if (page.origin === self.location.origin) {
    event.waitUntil(self.clients.openWindow(page.href));
  }
});
