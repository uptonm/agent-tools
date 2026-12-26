import type { ConnectorField } from "./connector";
import { ToolError } from "./errors";

/** For connectors that run on the home box and talk to something on the home network. */

/** A field for connectors whose device may have a certificate that nobody signed. */
export const selfSignedField = {
  label: "accept a self-signed certificate",
  kind: "switch",
  required: false,
  help: "Only for a device you trust on your own network. It only ever applies to the machine at home.",
} as const satisfies ConnectorField;

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
const SIGN_IN_TIMEOUT_MS = 15_000;

/**
 * For all the requests of one sign-in step together. The hosted app waits a
 * little longer, so it never gives up on a step that then works.
 */
export const signInDeadline = () => AbortSignal.timeout(SIGN_IN_TIMEOUT_MS);

export interface Device {
  /** What to call it in errors: "Home Assistant". */
  readonly label: string;
  /** Its address on the home network: `http://192.168.1.5:8123`. */
  readonly address: string;
  /** From `selfSignedField`. */
  readonly acceptSelfSigned?: string | undefined;
}

export interface DeviceRequest {
  /** With a leading slash. Encode what goes into it. */
  readonly path: string;
  readonly method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly headers?: Record<string, string>;
  /** Sent as JSON. */
  readonly body?: unknown;
  /** Sent as a form, instead of `body`. */
  readonly form?: Readonly<Record<string, string>>;
  /** An already encoded body, with its content type in the headers. */
  readonly rawBody?: string;
  /** Keep at most this many bytes plus one byte to mark a cut. */
  readonly maxBytes?: number;
  /** Ends it sooner than usual. */
  readonly signal?: AbortSignal;
  /** Whether this changes anything, for what an error should say. */
  readonly effect: "read" | "write";
}

export interface DeviceAnswer {
  readonly status: number;
  readonly headers: Headers;
  readonly bytes: Uint8Array;
}

/** A base address without a slash at the end, which may have a path of its own. */
export function deviceAddress({ label, address }: Device, path = ""): string {
  const url = URL.parse(address);
  if (url?.protocol !== "http:" && url?.protocol !== "https:") {
    throw new ToolError(
      "invalid_input",
      `The ${label} address must start with http:// or https://. Change it on the Connectors page.`,
    );
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}${path}`;
}

/** Bun's option to skip checking a certificate. The hosted app runs on Node, and stops here. */
function tlsOf({ acceptSelfSigned }: Device) {
  if (acceptSelfSigned !== "yes") return {};
  if (!("Bun" in globalThis)) {
    throw new Error(
      "Only the machine at home may accept a self-signed certificate.",
    );
  }
  return { tls: { rejectUnauthorized: false } };
}

/**
 * The same address and certificate rules, for a client that needs a socket to
 * the device. Pass `rejectUnauthorized` on to it as it is.
 */
export function deviceSocket(device: Device) {
  return {
    url: deviceAddress(device),
    rejectUnauthorized: !("tls" in tlsOf(device)),
  };
}

/** Whether a device's certificate passes the usual checks. False as well when it doesn't answer. */
export async function hasTrustedCertificate(
  address: string,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    await fetch(address, { method: "HEAD", redirect: "manual", signal });
    return true;
  } catch {
    return false;
  }
}

function isCertificateError(error: unknown): boolean {
  return /CERT|SIGNATURE|ISSUER/.test(String(Object(error).code));
}

async function boundedBytes(response: Response, maxBytes: number) {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const kept = value.subarray(0, maxBytes + 1 - bytes);
      chunks.push(kept);
      bytes += kept.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        break;
      }
    }
    return Buffer.concat(chunks, bytes);
  } finally {
    reader.releaseLock();
  }
}

/**
 * Sends one request to a device and returns whatever it answers, for the
 * connector's client to judge. Only throws when there's no answer. Never
 * follows a redirect, which could take the key somewhere else.
 */
export async function askDevice(
  device: Device,
  {
    path,
    method = "GET",
    headers,
    body,
    form,
    rawBody,
    maxBytes,
    signal,
    effect,
  }: DeviceRequest,
): Promise<DeviceAnswer> {
  const { label } = device;
  const url = deviceAddress(device, path);
  const tls = tlsOf(device);
  const timeout = effect === "read" ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS;
  try {
    const response = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined && { "content-type": "application/json" }),
        ...headers,
      },
      body:
        rawBody ??
        (form
          ? new URLSearchParams(form)
          : body === undefined
            ? undefined
            : JSON.stringify(body)),
      redirect: "manual",
      signal: signal ?? AbortSignal.timeout(timeout),
      ...tls,
    });
    const { status } = response;
    const bytes =
      maxBytes === undefined
        ? await response.bytes()
        : await boundedBytes(response, maxBytes);
    return { status, headers: response.headers, bytes };
  } catch (cause) {
    if (isCertificateError(cause)) {
      throw new ToolError(
        "upstream",
        `${label}'s certificate isn't trusted. If it's self-signed, accept that on the Connectors page.`,
        { cause },
      );
    }
    const caution =
      effect === "write"
        ? " The change may have been made, so check before trying again."
        : "";
    throw new ToolError(
      "upstream",
      `${label} did not answer the machine at home.${caution}`,
      { cause },
    );
  }
}
