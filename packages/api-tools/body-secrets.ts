import type { ApiCall, ApiConfig, ApiInput } from "@agent-tools/internal/api";
import { isSecretName } from "./secret-names";

function visit(
  value: unknown,
  isSecret: (name: string) => boolean,
  mask: (value: unknown) => unknown,
  clean: (value: unknown) => unknown = (value) => value,
  paths: NonNullable<ApiInput["secretPaths"]> = [],
): unknown {
  if (paths.some((path) => path.length === 0)) return mask(value);
  const under = (name: string | null) =>
    paths.flatMap(([part, ...rest]) =>
      part === name || part === null ? [rest] : [],
    );
  if (Array.isArray(value))
    return value.map((item) => visit(item, isSecret, mask, clean, under(null)));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [
        clean(name),
        isSecret(name)
          ? mask(inner)
          : visit(inner, isSecret, mask, clean, under(name)),
      ]),
    );
  }
  return clean(value);
}

const secretName = (config: ApiConfig, call: ApiCall) => (name: string) =>
  isSecretName(name) || config.bodySecret?.(call, name) === true;

export function secretLength(value: unknown): string {
  const text =
    typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  return `[hidden, ${text.length} ${text.length === 1 ? "character" : "characters"}]`;
}

export function withBodySecretLengths(
  config: ApiConfig,
  call: ApiCall,
  value: unknown,
  clean: (value: unknown) => unknown,
  paths?: ApiInput["secretPaths"],
): unknown {
  return visit(value, secretName(config, call), secretLength, clean, paths);
}

/** A service can echo the branches of an object in a different order. */
export function secretValues(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value !== "object") return [String(value)];
  return [JSON.stringify(value), ...Object.values(value).flatMap(secretValues)];
}

export function bodySecretValues(
  config: ApiConfig,
  call: ApiCall,
  value: unknown,
  paths?: ApiInput["secretPaths"],
): string[] {
  const secrets: string[] = [];
  visit(
    value,
    secretName(config, call),
    (value) => {
      secrets.push(...secretValues(value));
      return undefined;
    },
    undefined,
    paths,
  );
  return secrets;
}

export function structuredInput(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
