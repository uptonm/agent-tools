import { pathPart, ToolError } from "@agent-tools/internal";
import type {
  ApiCall,
  ApiConnector,
  ApiInput,
  ApiRequest,
  ApiRoute,
} from "@agent-tools/internal/api";
import { postRead, routeShape, runsFreeText, safeRead } from "./classify";
import { requestValue } from "./input";

const namedRead = (api: ApiConnector, call: ApiCall) =>
  call.method === "POST" &&
  api.config.readPosts?.some(
    (route) => route.method === "POST" && route.path === call.path,
  ) === true;

const variable = /^\{([a-zA-Z0-9_.-]+)\}(?::([A-Za-z0-9._-]+))?$/;
const segmentsOf = (path: string) => path.split("/").slice(1);

function invalidPath(): never {
  throw new ToolError(
    "invalid_input",
    "The input would change which API call runs.",
  );
}

export const decodedPathPart = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

function piece(part: string) {
  const match = variable.exec(part);
  if (match) return { variable: true, suffix: match[2]?.toLowerCase() ?? "" };
  const text = decodedPathPart(part).toLowerCase();
  const colon = text.indexOf(":");
  return colon > 0
    ? {
        variable: false,
        text: text.slice(0, colon),
        suffix: text.slice(colon + 1),
      }
    : { variable: false, text, suffix: "" };
}

interface IndexedRoute {
  readonly shape: string;
  readonly pieces: readonly ReturnType<typeof piece>[];
}

interface RouteIndex {
  readonly hasColonVerb: boolean;
  readonly byMethodAndLength: ReadonlyMap<string, readonly IndexedRoute[]>;
}

const indexByRoutes = new WeakMap<readonly ApiRoute[], RouteIndex>();

// The catalog's route lists are shared even when the sender changes.
function indexRoutes(routes: readonly ApiRoute[]): RouteIndex {
  const saved = indexByRoutes.get(routes);
  if (saved) return saved;
  const byMethodAndLength = new Map<string, IndexedRoute[]>();
  let hasColonVerb = false;
  for (const route of routes) {
    hasColonVerb ||= /\{[a-zA-Z0-9_.-]+\}:/.test(route.path);
    const pieces = segmentsOf(route.path).map(piece);
    const key = `${route.method} ${pieces.length}`;
    const entry = { shape: routeShape(route), pieces };
    const bucket = byMethodAndLength.get(key);
    if (bucket) bucket.push(entry);
    else byMethodAndLength.set(key, [entry]);
  }
  const index = { byMethodAndLength, hasColonVerb };
  indexByRoutes.set(routes, index);
  return index;
}

function checkPath(
  template: string,
  given: string,
  api: ApiConnector,
  method: ApiRoute["method"],
  indexes: readonly RouteIndex[],
) {
  const target = segmentsOf(given).map((part) => part.toLowerCase());
  const current = segmentsOf(template).map(piece);
  const shape = routeShape({ method, path: template });
  const key = `${method} ${target.length}`;
  const alsoMatches = ({ shape: otherShape, pieces }: IndexedRoute) => {
    if (otherShape === shape) return false;
    return (
      pieces.every((left, i) => {
        const given = target[i] ?? "";
        if (left.variable)
          return left.suffix
            ? given.endsWith(`:${left.suffix}`)
            : !current[i]?.suffix;
        const want = left.suffix ? `${left.text}:${left.suffix}` : left.text;
        return given === want;
      }) &&
      pieces.some((left, i) => {
        const here = current[i];
        return (
          (!left.variable && here?.variable) ||
          (left.suffix !== (here?.suffix ?? "") &&
            (left.variable || here?.variable))
        );
      })
    );
  };
  if (
    api.config.never({ method, path: template }) ||
    api.config.never({ method, path: given }) ||
    indexes.some((index) => index.byMethodAndLength.get(key)?.some(alsoMatches))
  )
    invalidPath();
}

export function requestOf(
  api: ApiConnector,
  call: ApiCall,
  values: Readonly<Record<string, unknown>>,
  showInput?: (input: ApiInput, value: unknown) => unknown,
): ApiRequest {
  const { method, media, path: template } = call;
  if (
    Object.values(values).reduce<number>(
      (sum, value) => sum + String(value).length,
      0,
    ) > 20_000
  ) {
    throw new ToolError(
      "invalid_input",
      "The request is longer than 20,000 characters.",
    );
  }
  if (
    call.effect === "read" &&
    !safeRead(call) &&
    (runsFreeText(call.inputs) ||
      (!postRead(call, call.title) && !namedRead(api, call)))
  )
    invalidPath();
  if (!template.startsWith("/") || /[?#\\%]/.test(template)) invalidPath();
  const indexes = [api.calls, api.config.ours, api.leftOut].map(indexRoutes);
  const forbidden = indexes.some(({ hasColonVerb }) => hasColonVerb)
    ? /[\\/%?#:\p{Cc}]/u
    : /[\\/%?#\p{Cc}]/u;
  const filled = segmentsOf(template).map((segment) => {
    const match = variable.exec(segment);
    if (!match) {
      if (
        !segment ||
        segment === "." ||
        segment === ".." ||
        /[{}]/.test(segment)
      )
        invalidPath();
      return { given: segment, sent: segment };
    }
    const input = call.inputs.find(
      ({ at, name, wireName }) =>
        at === "path" && (wireName ?? name) === match[1],
    );
    const raw = input && values[input.name];
    if (!input || (typeof raw !== "string" && typeof raw !== "number"))
      return invalidPath();
    const value = decodedPathPart(String(raw));
    if (forbidden.test(value)) return invalidPath();
    const verb = match[2] ? `:${match[2]}` : "";
    const shown = showInput ? String(showInput(input, value)) : value;
    return { given: `${value}${verb}`, sent: `${pathPart(shown)}${verb}` };
  });
  const given = `/${filled.map(({ given }) => given).join("/")}`;
  const path = `/${filled.map(({ sent }) => sent).join("/")}`;
  checkPath(template, given, api, method, indexes);
  const query = new URLSearchParams();
  const fields = new Map<string, unknown>();
  let whole: unknown;
  for (const input of call.inputs) {
    if (input.at === "path") continue;
    const raw = requestValue(input, values[input.name]);
    if (raw === undefined) continue;
    const value = showInput ? showInput(input, raw) : raw;
    if (input.at === "query") {
      for (const item of Array.isArray(value) ? value : [value]) {
        query.append(
          input.wireName ?? input.name,
          typeof item === "object" ? JSON.stringify(item) : String(item),
        );
      }
    } else if (input.whole) {
      whole = value;
    } else {
      fields.set(input.wireName ?? input.name, value);
    }
  }
  const body = whole ?? (fields.size ? Object.fromEntries(fields) : undefined);
  const encoded =
    body === undefined
      ? undefined
      : media === "image/jpeg" || media === "text/plain"
        ? String(body)
        : media === "application/x-www-form-urlencoded"
          ? new URLSearchParams(
              [...fields].map(([name, value]) => [name, String(value)]),
            ).toString()
          : JSON.stringify(body);
  return {
    method,
    path,
    query,
    ...(media && { media }),
    ...(call.headers && { headers: call.headers }),
    ...(encoded !== undefined && { body: encoded }),
  };
}
