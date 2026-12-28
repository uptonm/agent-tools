/** Linux can expose the API without rendering the icon badge. */
export function appBadgeAvailability() {
  if (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  ) {
    if (!("standalone" in navigator && navigator.standalone === true))
      return "install";
    if (
      typeof Notification !== "undefined" &&
      Notification.permission !== "granted"
    )
      return "permission";
  } else {
    if (!/Macintosh|Windows/.test(navigator.userAgent)) return "unsupported";
    if (!window.matchMedia("(display-mode: standalone)").matches)
      return typeof navigator.setAppBadge === "function"
        ? "install"
        : "unsupported";
  }
  return typeof navigator.setAppBadge === "function" &&
    typeof navigator.clearAppBadge === "function"
    ? "available"
    : "unsupported";
}

/** Sync from the same successful check that supplies the navigation badge. */
export async function syncAppBadge(count: number) {
  try {
    if (appBadgeAvailability() !== "available") return;
    if (count === 0) await navigator.clearAppBadge();
    else await navigator.setAppBadge(count);
  } catch {
    // Badging is optional and must never interrupt the page.
  }
}
