import { setTimeout as wait } from "node:timers/promises";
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
  /** Base64, with at most one byte beyond the hosted runner's cutoff. */
  readonly body: string;
  readonly cut: boolean;
  /** Bytes observed before reading stopped. */
  readonly bytes: number;
  /** Set by serve when it applied the connector's answer filter. */
  readonly filtered?: true;
}

/** A connector may filter protected answers before they leave the machine at home. */
export type HomeApiFilter = (
  request: HomeApiRequest,
  answer: DeviceAnswer,
  read: (path: string) => Promise<DeviceAnswer>,
) => Promise<DeviceAnswer>;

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
  signIn:
    | Readonly<Record<string, string>>
    | (() => Record<string, string> | Promise<Record<string, string>>),
  deadline = homeApiDeadline(request),
  filter?: HomeApiFilter,
): Promise<HomeApiAnswer> {
  checkApiTarget(request.path, request.query);
  checkApiTarget(pathOnDevice, request.query);
  if (!METHODS.has(request.method)) {
    throw new ToolError("invalid_input", "Invalid API method.");
  }
  await makeSure(device, isAt, deadline);
  const signedIn = typeof signIn === "function" ? await signIn() : signIn;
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
  const answer = await askApi(device, asked, deadline);
  if (!filter) return packed(answer);
  const read = (path: string) => {
    checkApiTarget(path, "");
    return askApi(
      device,
      {
        path,
        headers: { accept: "application/json", ...signedIn },
        maxBytes: API_MOST_BYTES,
        signal: deadline,
        effect: "read",
      },
      deadline,
    );
  };
  return { ...packed(await filter(request, answer, read)), filtered: true };
}

async function askApi(
  device: Device,
  asked: DeviceRequest,
  deadline: AbortSignal,
) {
  for (let attempt = 1; ; attempt++) {
    const answer = await askDevice(device, asked);
    if (answer.status < 500 || asked.effect !== "read" || attempt === 3)
      return answer;
    await wait(250 * attempt, undefined, { signal: deadline }).catch(() => {
      throw new ToolError(
        "upstream",
        "The Home Connection API request timed out.",
      );
    });
  }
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
