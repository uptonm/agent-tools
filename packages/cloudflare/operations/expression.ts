/**
 * Conditions in Cloudflare's rules language, made from plain fields and read
 * back into them. One that says anything else can be shown, but not changed.
 */

export interface Conditions {
  host?: string | undefined;
  /** Exactly this path. */
  path?: string | undefined;
  /** Every path that starts like this. */
  pathStart?: string | undefined;
  countries?: string[] | undefined;
  exceptCountries?: string[] | undefined;
  ips?: string[] | undefined;
  exceptIps?: string[] | undefined;
  exceptHosts?: string[] | undefined;
}

export const quoted = (value: string) =>
  `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
const unquoted = (value: string) =>
  value.slice(1, -1).replace(/\\(.)/g, "$1");

const STRING = String.raw`"(?:[^"\\]|\\.)*"`;

interface Form {
  key: keyof Conditions;
  /** Undefined when there's no such condition. */
  write(conditions: Conditions): string | undefined;
  /** What's between the first brackets is the value. */
  pattern: RegExp;
  read(value: string): string | string[];
}

const escaped = (text: string) => text.replace(/[().]/g, "\\$&");

const one = (
  key: "host" | "path" | "pathStart",
  start: string,
  end = "",
): Form => ({
  key,
  write: ({ [key]: value }) =>
    value === undefined ? undefined : `${start}${quoted(value)}${end}`,
  pattern: new RegExp(`^${escaped(start)}(${STRING})${escaped(end)}`),
  read: unquoted,
});

const several = (
  key: Exclude<keyof Conditions, "host" | "path" | "pathStart">,
  start: string,
  isQuoted = true,
): Form => ({
  key,
  write: ({ [key]: values }) =>
    values?.length
      ? `${start} {${values.map((each) => (isQuoted ? quoted(each) : each)).join(" ")}}`
      : undefined,
  pattern: new RegExp(`^${escaped(start)} \\{([^{}]*)\\}`),
  read: (value) => {
    const items = value.split(/\s+/).filter(Boolean);
    return isQuoted ? items.map(unquoted) : items;
  },
});

const FORMS: readonly Form[] = [
  one("host", "http.host eq "),
  one("path", "http.request.uri.path eq "),
  one("pathStart", "starts_with(http.request.uri.path, ", ")"),
  several("countries", "ip.src.country in"),
  several("exceptCountries", "not ip.src.country in"),
  several("ips", "ip.src in", false),
  several("exceptIps", "not ip.src in", false),
  several("exceptHosts", "not http.host in"),
];
const AND = " and ";
/** For every request. */
const ALL = "true";

export const writeExpression = (conditions: Conditions) =>
  FORMS.flatMap(({ write }) => write(conditions) ?? []).join(AND) || ALL;

function read(expression: string): Conditions | undefined {
  const conditions: Conditions = {};
  let rest = expression;
  while (rest) {
    const [found] = FORMS.flatMap((form) => {
      const [whole, value] = rest.match(form.pattern) ?? [];
      return value === undefined ? [] : [{ form, whole, value }];
    });
    if (!found?.whole || found.form.key in conditions) return undefined;
    Object.assign(conditions, {
      [found.form.key]: found.form.read(found.value),
    });
    rest = rest.slice(found.whole.length);
    if (rest && !rest.startsWith(AND)) return undefined;
    rest = rest.slice(AND.length);
  }
  return conditions;
}

/** Undefined when it says something that the plain fields can't. */
export function readExpression(expression: string): Conditions | undefined {
  const text = expression.trim();
  if (text === ALL) return {};
  // Cloudflare's dashboard puts brackets around the whole.
  const inside = text.match(/^\((.*)\)$/s)?.[1];
  return text ? (read(text) ?? (inside ? read(inside) : undefined)) : undefined;
}
