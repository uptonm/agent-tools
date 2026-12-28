// Safari can show the notification declaratively, including its app badge.
// Other browsers use the same message here.

async function refreshBadge(appBadge) {
  const nav = self.navigator;
  if (
    typeof nav?.setAppBadge !== "function" ||
    typeof nav.clearAppBadge !== "function" ||
    typeof appBadge !== "string" ||
    !/^\d+$/.test(appBadge) ||
    !Number.isSafeInteger(Number(appBadge))
  )
    return;

  // A delayed push can arrive after an answer. Prefer the current owner count
  // when the session is available, with the push snapshot for closed sessions.
  let count = Number(appBadge);
  try {
    const response = await fetch("/freshness", {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const { waiting } = await response.json();
      if (Number.isSafeInteger(waiting) && waiting >= 0) count = waiting;
    }
  } catch {
    // The notification can update its badge without a live session.
  }
  try {
    if (count === 0) await nav.clearAppBadge();
    else await nav.setAppBadge(count);
  } catch {
    // The OS may decline to display a badge.
  }
}

self.addEventListener("push", (event) => {
  // WebKit can supply a proposed notification instead of raw data. Its
  // declarative fallback already handles both the notification and badge.
  if (!event.data) return;
  const {
    title,
    navigate,
    app_badge: appBadge,
    ...options
  } = event.data.json().notification;
  event.waitUntil(
    self.registration.showNotification(title, {
      ...options,
      icon: "/icon-192.png",
      data: { navigate },
    }),
  );
  event.waitUntil(refreshBadge(appBadge));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const page = new URL(event.notification.data.navigate);
  // Only this site's own pages, whatever a message says.
  if (page.origin === self.location.origin) {
    event.waitUntil(self.clients.openWindow(page.href));
  }
});
