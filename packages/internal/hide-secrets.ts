const HIDDEN = "[hidden]";

/** Field names, as snake_case, that hold a secret. */
const SECRET_NAME =
  /(^|_)(pass|passwd|password|passphrase|psk|secret|token|credentials?|community|preshared_keys?|access_key|api_key|auth_key|private_key|shared_key|syslog_key|configuration_file|share_link|rtsp_alias)(_|$)/;

const PRIVATE_KEY_TEXT = /PRIVATE KEY-----|OpenVPN Static key|PrivateKey\s*=/;

function isSecret(name: string, value: unknown): boolean {
  if (value === null || value === "" || typeof value === "boolean")
    return false;
  if (typeof value === "string" && PRIVATE_KEY_TEXT.test(value)) return true;
  const snake = name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  // UniFi marks what it treats as private with x_.
  return snake.startsWith("x_") || SECRET_NAME.test(snake);
}

/** For text with addresses in it, such as a picture's: `/api/image?token=...`. */
export function hideUrlTokens(text: string): string {
  return text.replace(/([?&]\w*token=)[^&\s"'<>]+/gi, `$1${HIDDEN}`);
}

/** Copies data from a device, with every password, key and token replaced. */
export function hideSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(hideSecrets);
  if (typeof value === "string") return hideUrlTokens(value);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, inner]) => [
      name,
      isSecret(name, inner) ? HIDDEN : hideSecrets(inner),
    ]),
  );
}
