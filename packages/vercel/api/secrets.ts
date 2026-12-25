/** The value of a variable, under the paths Vercel uses for them. */
export function secretField(path: string, name: string): boolean {
  return (
    name === "value" &&
    (path === "/v1/env" ||
      path.startsWith("/v1/env/") ||
      /\/env(?:\/|$)/.test(path) ||
      /\/(?:variables|secrets)(?:\/|$)/.test(path))
  );
}
