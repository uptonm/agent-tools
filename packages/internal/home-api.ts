import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
} from "./device";
import { ToolError } from "./errors";
import { makeSure, type Recognise } from "./recognise";

/** Same limits as the hosted API runner. */
export const API_MOST_BYTES = 2_000_000;

type HomeApiTransport = (
  userId: string,
  service: string,
  request: HomeApiRequest,
) => Promise<HomeApiAnswer>;

let transport: HomeApiTransport | undefined;

/** The hosted app sets this, so a connector's `send` never imports the site. */
export function setHomeApiTransport(next: HomeApiTransport): void {
  transport = next;
}

export async function sendHomeApiRequest(
  userId: string,
  service: string,
  request: HomeApiRequest,
): Promise<HomeApiAnswer> {
  if (!transport) {
    throw new ToolError(
      "internal",
      "Home Connection isn't ready to send this API request.",
    );
  }
  return transport(userId, service, request);
}

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);

export const homeApiDeadline = ({ effect }: HomeApiRequest) =>
  AbortSignal.timeout(effect === "read" ? 15_000 : 30_000);

export interface HomeApiRequest {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly body?: string;
  readonly media?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly effect: "read" | "write";
}

export interface HomeApiAnswer {
  readonly status: number;
  readonly contentType: string | null;
  /** The body, as it came, cut when it was longer than the hosted runner keeps. */
  readonly body: string;
  readonly cut: boolean;
  readonly bytes: number;
}

/** Path and query arrive as data. Refuse anything that could leave this device. */
export function checkApiTarget(path: string, query: string): void {
  const bad = (part: string) => /\.\.|\/\/|\\|\p{Cc}/u.test(part);
  const invalid = () => new ToolError("invalid_input", "Invalid API path.");
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
    if (bad(decodeURIComponent(query))) throw invalid();
  } catch {
    throw invalid();
  }
  if (
    !path.startsWith("/") ||
    path !== path.trim() ||
    /[?#]/.test(path) ||
    /[?#%]/.test(decoded) ||
    /%2f/i.test(path) ||
    decoded.split("/").includes(".") ||
    query.includes("#") ||
    bad(path) ||
    bad(decoded) ||
    bad(query)
  ) {
    throw new ToolError("invalid_input", "Invalid API path.");
  }
}

const FORBIDDEN_HEADERS = new Set([
  "authorization",
  "cookie",
  "host",
  "x-api-key",
  "x-http-method",
  "x-http-method-override",
  "x-method-override",
  "x-original-url",
  "x-rewrite-url",
]);

function safeHeaders(
  given: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(given ?? {})) {
    if (FORBIDDEN_HEADERS.has(name.toLowerCase())) continue;
    headers[name] = value;
  }
  return headers;
}

/**
 * Sends one finished API request to the saved address of one connector, after
 * `makeSure`. Never another host, and never a redirect.
 */
export async function sendApiAtHome(
  device: Device,
  isAt: Recognise,
  request: HomeApiRequest,
  pathOnDevice: string,
  signIn: () => Record<string, string> | Promise<Record<string, string>>,
  deadline = homeApiDeadline(request),
): Promise<HomeApiAnswer> {
  checkApiTarget(request.path, request.query);
  checkApiTarget(pathOnDevice, request.query);
  if (!METHODS.has(request.method)) {
    throw new ToolError("invalid_input", "Invalid API method.");
  }
  await makeSure(device, isAt, deadline);
  const signedIn = await signIn();
  const query = request.query ? `?${request.query}` : "";
  const path = `${pathOnDevice}${query}`;
  const asked: DeviceRequest = {
    path,
    method: request.method as DeviceRequest["method"],
    headers: {
      accept: "application/json",
      ...safeHeaders(request.headers),
      ...signedIn,
      ...(request.body !== undefined
        ? { "content-type": request.media ?? "application/json" }
        : {}),
    },
    ...(request.body !== undefined && { rawBody: request.body }),
    maxBytes: API_MOST_BYTES,
    signal: deadline,
    effect: request.effect,
  };
  const answer = await askDevice(device, asked);
  return packed(answer);
}

function packed({ status, headers, bytes }: DeviceAnswer): HomeApiAnswer {
  const cut = bytes.byteLength > API_MOST_BYTES;
  const kept = cut ? bytes.subarray(0, API_MOST_BYTES + 1) : bytes;
  return {
    status,
    contentType: headers.get("content-type"),
    body: Buffer.from(kept).toString("base64"),
    cut,
    bytes: bytes.byteLength,
  };
}
