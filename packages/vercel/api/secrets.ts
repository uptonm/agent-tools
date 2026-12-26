/** Drain authentication and the values of variables. */
export function secretField(path: string, name: string): boolean {
  if (/\/(?:log-)?drains(?:\/|$)/.test(path))
    return name === "endpoint" || name === "headers";
  return (
    name === "value" &&
    (path === "/v1/env" ||
      path.startsWith("/v1/env/") ||
      /\/env(?:\/|$)/.test(path) ||
      /\/(?:variables|secrets)(?:\/|$)/.test(path))
  );
}
