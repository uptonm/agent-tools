/** Notification URLs can carry credentials in their hosts, paths or query. */
export const secretField = (path: string, name: string) =>
  /^(?:fingerprint|settings|webhooks|notify)$/i.test(name) ||
  (path === "/api/beszel/info" && name === "key") ||
  (path === "/api/beszel/heartbeat-status" && name === "url") ||
  (path === "/api/beszel/containers/info" && name === "info");
