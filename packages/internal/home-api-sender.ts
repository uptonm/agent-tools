import type { ApiCall, ApiRequest } from "./api";
import { ToolError } from "./errors";
import { sendHomeApiRequest } from "./home-api";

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
  const direct = matches.find(({ method }) => method === request.method);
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
  apiKey: string,
) {
  const effect = effectOf(calls, request);
  const reply = await sendHomeApiRequest(userId, service, {
    ...request,
    query: request.query.toString(),
    effect,
  });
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
    secrets: [apiKey],
  };
}
