import type { ApiCall, ApiConfig } from "@agent-tools/internal/api";
import { isSecretName } from "./secret-names";

function visit(
  value: unknown,
  isSecret: (name: string) => boolean,
  mask: (value: unknown) => unknown,
  secret = false,
  clean: (value: unknown) => unknown = (value) => value,
): unknown {
  if (Array.isArray(value))
    return value.map((item) => visit(item, isSecret, mask, secret, clean));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [
        clean(name),
        visit(inner, isSecret, mask, secret || isSecret(name), clean),
      ]),
    );
  }
  return secret ? mask(value) : clean(value);
}

const secretName = (config: ApiConfig, call: ApiCall) => (name: string) =>
  isSecretName(name) || config.bodySecret?.(call, name) === true;

export function withBodySecretLengths(
  config: ApiConfig,
  call: ApiCall,
  value: unknown,
  clean: (value: unknown) => unknown,
): unknown {
  return visit(
    value,
    secretName(config, call),
    (value) => {
      const length = String(value ?? "").length;
      return `[hidden, ${length} ${length === 1 ? "character" : "characters"}]`;
    },
    false,
    clean,
  );
}

export function bodySecretValues(
  config: ApiConfig,
  call: ApiCall,
  value: unknown,
): string[] {
  const secrets: string[] = [];
  visit(value, secretName(config, call), (value) => {
    if (value !== null && value !== undefined) secrets.push(String(value));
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
