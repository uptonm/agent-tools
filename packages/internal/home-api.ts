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

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** Path and query arrive as data. Refuse anything that could leave this device. */
export function checkApiTarget(path: string, query: string): void {
  const parts = [path, query, decoded(path), decoded(query)];
  for (const part of parts) {
    if (
      part.includes("..") ||
      part.includes("//") ||
      part.includes("\\") ||
      part.includes("://") ||
      /[\0\r\n]/.test(part)
    ) {
      throw new ToolError("invalid_input", "Invalid API path.");
    }
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("?")) {
    throw new ToolError("invalid_input", "Invalid API path.");
  }
}

const FORBIDDEN_HEADERS = new Set([
  "authorization",
  "cookie",
  "host",
  "x-api-key",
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

function bodyOf(request: HomeApiRequest): unknown {
  if (request.body === undefined) return undefined;
  if (!request.media || request.media === "application/json") {
    try {
      return JSON.parse(request.body);
    } catch {
      return request.body;
    }
  }
  return request.body;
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
  signIn: Record<string, string>,
): Promise<HomeApiAnswer> {
  checkApiTarget(request.path, request.query);
  if (!METHODS.has(request.method)) {
    throw new ToolError("invalid_input", "Invalid API method.");
  }
  await makeSure(device, isAt);
  const query = request.query ? `?${request.query}` : "";
  const path = `${pathOnDevice}${query}`;
  checkApiTarget(pathOnDevice, request.query);
  if (request.method === "HEAD") {
    throw new ToolError("invalid_input", "Invalid API method.");
  }
  const asked: DeviceRequest = {
    path,
    method: request.method as DeviceRequest["method"],
    headers: {
      accept: "application/json",
      ...safeHeaders(request.headers),
      ...signIn,
      ...(request.media && request.body !== undefined
        ? { "content-type": request.media }
        : {}),
    },
    ...(request.body !== undefined && { body: bodyOf(request) }),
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
