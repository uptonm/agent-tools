import { pathPart, ToolError } from "@agent-tools/internal";
import type {
  ApiCall,
  ApiConnector,
  ApiRequest,
  ApiRoute,
} from "@agent-tools/internal/api";
import { postRead, routeShape, safeRead } from "./classify";
import { requestValue } from "./input";

const variable = /^\{([a-zA-Z0-9_.-]+)\}$/;
const segmentsOf = (path: string) => path.split("/").slice(1);

function invalidPath(): never {
  throw new ToolError(
    "invalid_input",
    "The input would change which API call runs.",
  );
}

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const sameRoute = (left: ApiRoute, right: ApiRoute) =>
  routeShape(left) === routeShape(right);

function checkPath(
  template: string,
  given: string,
  api: ApiConnector,
  method: ApiRoute["method"],
) {
  const target = segmentsOf(given).map((part) => part.toLowerCase());
  const current = segmentsOf(template);
  const alsoMatches = (route: ApiRoute) => {
    if (route.method !== method || sameRoute(route, { method, path: template }))
      return false;
    const other = segmentsOf(route.path);
    if (other.length !== target.length) return false;
    return (
      other.every(
        (part, i) =>
          variable.test(part) || decoded(part).toLowerCase() === target[i],
      ) &&
      other.some(
        (part, i) => !variable.test(part) && variable.test(current[i] ?? ""),
      )
    );
  };
  if (
    api.config.never({ method, path: template }) ||
    api.config.never({ method, path: given }) ||
    api.calls.some(alsoMatches) ||
    api.config.ours.some(alsoMatches) ||
    (api.leftOut ?? []).some(alsoMatches)
  )
    invalidPath();
}

export function requestOf(
  api: ApiConnector,
  call: ApiCall,
  values: Readonly<Record<string, unknown>>,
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
  if (call.effect === "read" && !safeRead(call) && !postRead(call, call.title))
    invalidPath();
  if (!template.startsWith("/") || /[?#\\%]/.test(template)) invalidPath();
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
    if (typeof raw !== "string" && typeof raw !== "number")
      return invalidPath();
    const value = decoded(String(raw));
    if (/[\\/%?#\p{Cc}]/u.test(value)) return invalidPath();
    return { given: value, sent: pathPart(value) };
  });
  const given = `/${filled.map(({ given }) => given).join("/")}`;
  const path = `/${filled.map(({ sent }) => sent).join("/")}`;
  checkPath(template, given, api, method);
  const query = new URLSearchParams();
  const fields = new Map<string, unknown>();
  let whole: unknown;
  for (const input of call.inputs) {
    if (input.at === "path") continue;
    const value = requestValue(input, values[input.name]);
    if (value === undefined) continue;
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
    ...(encoded !== undefined && { body: encoded }),
  };
}
