import { hideSecrets, pathPart } from "@agent-tools/internal";
import { isCursorOrCount, isSecretName } from "./secret-names";

const HIDDEN = "[hidden]";
const KEY =
  /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)|(?:OpenVPN Static key|PrivateKey\s*=)[^\n]*(?:\n[0-9a-f]+)*/gi;
const SERVICE_TOKEN =
  /\b(?:gh[pousr]_[\w]+|github_pat_[\w]+|(?:sk|pk)_(?:test|live)_[\w]+|xox[a-z]-[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+|lin_api_[\w]+|ya29\.[\w.-]+|AIza[\w-]{20,}|[\w-]{24}\.[\w-]{6}\.[\w-]{27,})\b/g;
const DISCORD_WEBHOOK =
  /(?:https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com)?(?:\/api(?:\/v\d+)?)?\/webhooks\/\d+\/[\w-]+/gi;
const AUTH_HEADER =
  /((?:\bproxy-)?\bauthorization["']?[ \t]*[:=][ \t]*["']?)(?:Bearer|Basic)[ \t]+[\w.~+/-]+=*/gi;
// A word after "Bearer" can be a title. A token is long and has digits.
const BEARER = /\b(Bearer)[ \t]+(?=[\w.~+/-]*\d)[\w.~+/-]{20,}=*/gi;
const BASIC = /\b(Basic)[ \t]+([\da-z+/]+={0,2})(?![\da-z+/=])/gi;
const QUERY_SECRET = /^(?:sig|signature|x-amz-signature)$/i;
const ASSIGNMENT =
  /(["']?)(?<![\w-])([\w-]+)\1(\s*[:=]\s*)(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;}&<>"']+)/g;
const QUERY = /([?&])([\w%.-]+)=([^&\s"'<>]+)/g;
const QUERY_NAME = /[?&]([\w%.-]+)=/g;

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
    return value.replace(/(?:%[\da-f]{2})+/gi, (bytes) =>
      Buffer.from(bytes.replaceAll("%", ""), "hex").toString("utf8"),
    );
  }
};

const encoded = (value: string) =>
  new URLSearchParams({ value }).toString().slice("value=".length);

function secretQueryName(name: string, redactions: Redactions) {
  return (
    isSecretName(name) ||
    QUERY_SECRET.test(name) ||
    redactions.marks.has(name) ||
    redactions.secretField?.(name) === true
  );
}

function hasSecretQuery(text: string, redactions: Redactions) {
  for (const [, name] of text.matchAll(QUERY_NAME)) {
    if (name && secretQueryName(decoded(name), redactions)) return true;
  }
  return false;
}

function filterText(text: string, redactions: Redactions) {
  return text
    .replace(KEY, HIDDEN)
    .replace(SERVICE_TOKEN, HIDDEN)
    .replace(DISCORD_WEBHOOK, HIDDEN)
    .replace(AUTH_HEADER, `$1${HIDDEN}`)
    .replace(BEARER, `$1 ${HIDDEN}`)
    .replace(BASIC, (all, scheme, value: string) => {
      const bytes = Buffer.from(value, "base64");
      const canonical = bytes.toString("base64");
      return (value === canonical || value === canonical.replace(/=+$/, "")) &&
        bytes.includes(58)
        ? `${scheme} ${HIDDEN}`
        : all;
    })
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
      secretQueryName(decoded(name), redactions) ||
      hasSecretQuery(value, redactions)
        ? `${sep}${name}=${HIDDEN}`
        : all,
    );
}

export function hideApiText(text: string, redactions: Redactions): string {
  const decodedSecrets = text.includes("%")
    ? text.replace(/[^\s"'<>]+/g, (part) => {
        if (!part.includes("%")) return part;
        const expanded = decoded(decoded(part));
        if (expanded === part) return part;
        // An encoded URL can itself be a query value. Look at its inner names too.
        return hasSecretQuery(expanded, redactions) ||
          filterText(expanded, redactions) !== expanded ||
          redactions.values.some((value) => value && expanded.includes(value))
          ? HIDDEN
          : part;
      })
    : text;
  const safe = filterText(decodedSecrets, redactions);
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
