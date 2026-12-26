import { askDevice, type Device, type DeviceAnswer } from "./device";
import { ToolError } from "./errors";

/**
 * Finding out what answers at an address before a key or password goes there.
 * Addresses are typed in or found by a search, and a router may give one to
 * another device. This finds mistakes. It can't tell a device that pretends.
 */

const CHECK_TIMEOUT_MS = 8_000;
const CHECK_MOST_BYTES = 2_000_000;

/** Whether the service answers there. Must send nothing secret. Throws when nothing answers. */
export type Recognise = (
  device: Device,
  signal: AbortSignal,
) => Promise<boolean>;

/** How the home box finds a service on its own network, when the user asks for that. */
export interface DeviceSearch {
  /** Where the service usually is on one machine: `http://192.168.1.5:8123`. */
  addressOn(host: string): string;
  /** Whether it's at an address. */
  readonly isAt: Recognise;
  /** A stricter one, for looking at every device. Missing one does no harm there. */
  readonly isSurelyAt?: Recognise;
}

/** Throws unless the right service answers there. Call it before the first request with a key. */
export async function makeSure(
  device: Device,
  isRight: Recognise,
  signal = AbortSignal.timeout(CHECK_TIMEOUT_MS),
): Promise<void> {
  if (await isRight(device, signal)) return;
  const { label } = device;
  throw new ToolError(
    "upstream",
    `What answers at the ${label} address isn't ${label}, or it's still starting. Nothing was sent. Check the address on the Connectors page.`,
  );
}

const ask = (device: Device, path: string, signal: AbortSignal) =>
  askDevice(device, {
    path,
    signal,
    maxBytes: CHECK_MOST_BYTES,
    effect: "read",
  });

/** Undefined when the body isn't JSON. */
export function jsonIn({ bytes }: DeviceAnswer): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/** For a web app whose own description of itself, its manifest, has its name. */
export const hasManifest =
  (path: string, name: string): Recognise =>
  async (device, signal) =>
    Object(jsonIn(await ask(device, path, signal))).name === name;

/** For a web app whose page has its name as the title. */
export const hasTitle =
  (title: string): Recognise =>
  async (device, signal) => {
    const { bytes } = await ask(device, "/", signal);
    return new TextDecoder().decode(bytes).includes(`<title>${title}</title>`);
  };

/**
 * For an app on a UniFi console. Without a key or a session, the console
 * answers 401 for an app it has, and 404 for one it hasn't. It also describes
 * its hardware to anyone, which `mustSayConsole` insists on. When something
 * there describes itself as anything else, it's never the console.
 */
export const isConsoleApp =
  (path: string, { mustSayConsole = false } = {}): Recognise =>
  async (device, signal) => {
    const [app, system] = await Promise.all([
      ask(device, path, signal),
      ask(device, "/api/system", signal).catch(() => undefined),
    ]);
    const about = system?.status === 200 ? jsonIn(system) : undefined;
    const isConsole = typeof Object(about).hardware?.shortname === "string";
    if (about === undefined ? mustSayConsole : !isConsole) return false;
    return app.status === 401;
  };
