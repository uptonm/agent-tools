import type { ApiCall, ApiConfig } from "@agent-tools/internal/api";
import { isSecretName } from "./secret-names";

function visit(
  value: unknown,
  isSecret: (name: string) => boolean,
  mask: (value: unknown) => unknown,
  clean: (value: unknown) => unknown = (value) => value,
): unknown {
  if (Array.isArray(value))
    return value.map((item) => visit(item, isSecret, mask, clean));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [
        clean(name),
        isSecret(name) ? mask(inner) : visit(inner, isSecret, mask, clean),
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
): unknown {
  return visit(value, secretName(config, call), secretLength, clean);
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
): string[] {
  const secrets: string[] = [];
  visit(value, secretName(config, call), (value) => {
    secrets.push(...secretValues(value));
    return undefined;
  });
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
