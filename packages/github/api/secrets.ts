/** Values under GitHub's secret and variable paths. */
export function secretField(path: string, name: string): boolean {
  return name === "value" && /\/(?:env|variables|secrets)(?:\/|$)/.test(path);
}
