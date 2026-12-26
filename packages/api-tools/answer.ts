import { hideSecrets, pathPart } from "@agent-tools/internal";
import { isCursorOrCount, isSecretName } from "./secret-names";

const HIDDEN = "[hidden]";
const KEY =
  /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)|(?:OpenVPN Static key|PrivateKey\s*=)[^\n]*(?:\n[0-9a-f]+)*/gi;
const SERVICE_TOKEN =
  /\b(?:gh[pousr]_[\w]+|github_pat_[\w]+|(?:sk|pk)_(?:test|live)_[\w]+|xox[a-z]-[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+|lin_api_[\w]+|ya29\.[\w.-]+|AIza[\w-]{20,}|[\w-]{24}\.[\w-]{6}\.[\w-]{27,})\b/g;
const DISCORD_WEBHOOK =
  /(?:https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com)?(?:\/api(?:\/v\d+)?)?\/webhooks\/\d+\/[\w-]+/gi;
const QUERY_SECRET = /^(?:sig|signature|x-amz-signature)$/i;
const ASSIGNMENT =
  /(["']?)(?<![\w-])([\w-]+)\1(\s*[:=]\s*)(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;}&<>"']+)/g;
const QUERY = /([?&])([\w%.-]+)=([^&\s"'<>]+)/g;

export interface Redactions {
  readonly marks: ReadonlySet<string>;
  readonly values: readonly string[];
  readonly secretField?: (name: string) => boolean;
  readonly answerField?: (
    name: string,
    value: unknown,
    object: Readonly<Record<string, unknown>>,
  ) => unknown;
}

const decoded = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const encoded = (value: string) =>
  new URLSearchParams({ value }).toString().slice("value=".length);

export function hideApiText(text: string, redactions: Redactions): string {
  const safe = text
    .replace(KEY, HIDDEN)
    .replace(SERVICE_TOKEN, HIDDEN)
    .replace(DISCORD_WEBHOOK, HIDDEN)
    .replace(/\b(Bearer|Basic)\s+[\w.+/=-]+/gi, `$1 ${HIDDEN}`)
    .replace(
      /(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi,
      `$1${HIDDEN}@`,
    )
    .replace(ASSIGNMENT, (all, quote, name, delimiter) => {
      return isSecretName(name) ||
        redactions.marks.has(name) ||
        redactions.secretField?.(name)
        ? `${quote}${name}${quote}${delimiter}${HIDDEN}`
        : all;
    })
    .replace(QUERY, (all, sep, name, value) =>
      isSecretName(decoded(name)) ||
      QUERY_SECRET.test(decoded(name)) ||
      redactions.marks.has(decoded(name)) ||
      redactions.secretField?.(decoded(name)) ||
      hideApiTextValue(decoded(value)) !== decoded(value)
        ? `${sep}${name}=${HIDDEN}`
        : all,
    );
  return redactions.values
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce(
      (rest, value) =>
        rest
          .replaceAll(JSON.stringify(value).slice(1, -1), HIDDEN)
          .replaceAll(value, HIDDEN)
          .replaceAll(encoded(value), HIDDEN)
          .replaceAll(
            value === "." || value === ".." ? value : pathPart(value),
            HIDDEN,
          ),
      safe,
    );
}

const hideApiTextValue = (text: string) =>
  text.replace(SERVICE_TOKEN, HIDDEN).replace(KEY, HIDDEN);

/** Filters every level of returned data, whether or not the description names its fields. */
export function hideApiAnswer(value: unknown, redactions: Redactions): unknown {
  if (typeof value === "string") return hideApiText(value, redactions);
  if (typeof value === "number" && redactions.values.includes(String(value)))
    return HIDDEN;
  if (Array.isArray(value))
    return value.map((entry) => hideApiAnswer(entry, redactions));
  if (!value || typeof value !== "object") return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(object).map(([name, inner]) => {
      const internal = hideSecrets({
        [name]: "" === inner ? "" : "field",
      }) as Record<string, unknown>;
      const secret =
        redactions.marks.has(name) ||
        redactions.secretField?.(name) ||
        (!isCursorOrCount(name) &&
          (isSecretName(name) || internal[name] === HIDDEN));
      return [
        hideApiText(name, redactions),
        secret
          ? HIDDEN
          : hideApiAnswer(
              redactions.answerField
                ? redactions.answerField(name, inner, object)
                : inner,
              redactions,
            ),
      ];
    }),
  );
}
