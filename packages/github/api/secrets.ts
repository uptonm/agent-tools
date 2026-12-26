import type { ApiRoute } from "@agent-tools/internal/api";

export function bodySecret({ path }: ApiRoute, name: string): boolean {
  if (name === "encrypted_value")
    return /\/(?:secrets|private-registries)(?:\/|$)/.test(path);
  return name === "value" && /\/(?:env|variables|secrets)(?:\/|$)/.test(path);
}

/** Values under GitHub's secret and variable paths. */
export function secretField(path: string, name: string): boolean {
  return (
    name === "encrypted_value" || bodySecret({ method: "GET", path }, name)
  );
}
