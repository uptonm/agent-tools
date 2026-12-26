import type { ApiCall, ApiRequest } from "./api";
import { ToolError } from "./errors";
import type { HomeApiAnswer, HomeApiRequest } from "./home-api";

type HomeApiTransport = (
  userId: string,
  service: string,
  request: HomeApiRequest,
  saved: Record<string, string>,
) => Promise<HomeApiAnswer>;

let transport: HomeApiTransport | undefined;

/** The hosted app sets this, so a connector's sender never imports the site. */
export function setHomeApiTransport(next: HomeApiTransport): void {
  transport = next;
}

/** Send only the saved values selected by this connector's hosted sender. */
export function sendHomeApiRequest(
  userId: string,
  service: string,
  request: HomeApiRequest,
  saved: Readonly<Record<string, string | undefined>>,
): Promise<HomeApiAnswer> {
  if (!transport) {
    throw new ToolError(
      "internal",
      "Home Connection isn't ready to send this API request.",
    );
  }
  const fields = Object.entries(saved).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  return transport(userId, service, request, Object.fromEntries(fields));
}

function matchesPath(template: string, path: string) {
  const parts = path.split("/");
  const route = template.split("/");
  return (
    route.length === parts.length &&
    route.every((part, index) => {
      const variable = /^\{[^}]+\}(.*)$/.exec(part);
      return variable
        ? !!parts[index] && parts[index].endsWith(variable[1] ?? "")
        : part === parts[index];
    })
  );
}

function effectOf(calls: readonly ApiCall[], request: ApiRequest) {
  const matches = calls.filter(({ path }) => matchesPath(path, request.path));
  const direct =
    matches.find(
      ({ method, path }) => method === request.method && path === request.path,
    ) ?? matches.find(({ method }) => method === request.method);
  if (direct) return direct.effect === "read" ? "read" : "write";
  // A preview can use a GET already covered by a handmade tool.
  if (request.method === "GET" && matches.some((call) => call.before)) {
    return "read";
  }
  throw new ToolError(
    "invalid_input",
    "No local API call matches this request.",
  );
}

/** Carries the generated call's effect through the tunnel for retry and timeout decisions. */
export async function sendLocalApi(
  userId: string,
  service: string,
  calls: readonly ApiCall[],
  request: ApiRequest,
  saved: Readonly<Record<string, string | undefined>>,
  ...secrets: string[]
) {
  const effect = effectOf(calls, request);
  const reply = await sendHomeApiRequest(
    userId,
    service,
    { ...request, query: request.query.toString(), effect },
    saved,
  );
  // The hosted runner can retry a GET on 5xx, even when its effect is a write.
  if (effect === "write" && reply.status >= 500) {
    throw new ToolError(
      "upstream",
      `The service returned ${reply.status}. Check whether the change happened before trying again.`,
    );
  }
  const noBody =
    request.method === "HEAD" || [204, 205, 304].includes(reply.status);
  return {
    response: new Response(noBody ? null : Buffer.from(reply.body, "base64"), {
      status: reply.status,
      headers: reply.contentType ? { "content-type": reply.contentType } : {},
    }),
    secrets: saved.apiKey ? [...secrets, saved.apiKey] : secrets,
  };
}
