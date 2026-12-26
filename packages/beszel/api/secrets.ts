/** Notification and HTTP monitor URLs can carry credentials anywhere in the address. */
export const secretField = (path: string, name: string) =>
  /^(?:fingerprint|settings|webhooks|notify)$/i.test(name) ||
  (path === "/api/beszel/info" && name === "key") ||
  (path === "/api/beszel/heartbeat-status" && name === "url") ||
  (path.startsWith("/api/collections/network_monitors/records") &&
    name === "target") ||
  (path === "/api/beszel/systemd/info" &&
    /^(?:Environment|Documentation|Exec(?!MainPID|MainStartTimestampRealtime))/i.test(
      name,
    )) ||
  (path === "/api/beszel/containers/info" && name === "info");
