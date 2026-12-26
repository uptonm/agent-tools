import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector, ApiRequest } from "@agent-tools/internal/api";

const API = "https://api.cloudflare.com/client/v4";

const fields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
} as const;

const readsByMethod = (method: ApiRequest["method"]) =>
  method === "GET" || method === "HEAD";

/** The shared sender retries GET and HEAD. A failure on a write must stop there. */
export function sendFor(calls: ApiConnector["calls"]): ApiConnector["send"] {
  const changes = calls
    .filter(({ method, effect }) => readsByMethod(method) && effect !== "read")
    .map(({ method, path }) => ({
      method,
      segments: path.split("/").map((part) => {
        const parameter = /^\{[^}]+\}(:[\w.-]+)?$/.exec(part);
        return parameter ? { suffix: parameter[1] ?? "" } : { part };
      }),
    }));
  const checkChange = ({ method, path }: ApiRequest) => {
    if (!readsByMethod(method)) return false;
    const parts = path.split("/");
    return changes.some(
      (route) =>
        route.method === method &&
        route.segments.length === parts.length &&
        route.segments.every((segment, index) =>
          segment.suffix === undefined
            ? segment.part === parts[index]
            : parts[index]?.endsWith(segment.suffix),
        ),
    );
  };

  return async (request, context) => {
    if (!request.path.startsWith("/") || request.path.startsWith("//")) {
      throw new ToolError("invalid_input", "Invalid Cloudflare API path.");
    }
    const { accessToken } = await readFields("cloudflare", fields, context);
    const address = new URL(`${API}${request.path}`);
    address.search = request.query.toString();
    const changesOnReadMethod = checkChange(request);
    try {
      const response = await fetch(address, {
        method: request.method,
        headers: {
          ...request.headers,
          authorization: `Bearer ${accessToken}`,
          ...(request.media &&
            request.body !== undefined && { "content-type": request.media }),
        },
        ...(request.body !== undefined && { body: request.body }),
        redirect: "manual",
        signal: AbortSignal.timeout(
          readsByMethod(request.method) && !changesOnReadMethod
            ? 15_000
            : 30_000,
        ),
      });
      if (!changesOnReadMethod || response.status < 500)
        return { response, secrets: [accessToken] };
      await response.body?.cancel();
    } catch (error) {
      if (!changesOnReadMethod) throw error;
    }
    throw new ToolError(
      "upstream",
      "Cloudflare did not complete the request. Check whether the change happened before trying again.",
    );
  };
}
