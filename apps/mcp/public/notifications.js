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
  event.waitUntil(self.clients.openWindow(event.notification.data.navigate));
});
