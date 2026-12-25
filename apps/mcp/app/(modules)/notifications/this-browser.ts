/**
 * What the browser itself knows about notifications. All of it runs in the
 * page, because no server can ask for this.
 */

/** The script that shows them where the browser doesn't by itself. It's in the folder `public`. */
const WORKER = "/notifications.js";

const BROWSERS = [
  ["Edg", "Edge"],
  ["OPR", "Opera"],
  ["Firefox", "Firefox"],
  ["Chrome", "Chrome"],
  ["Safari", "Safari"],
] as const;

const SYSTEMS = [
  ["Android", "Android"],
  ["Windows", "Windows"],
  ["Macintosh", "a Mac"],
  ["CrOS", "a Chromebook"],
  ["Linux", "Linux"],
] as const;

/** What the owner calls it: "iPhone", or "Chrome on a Mac". An iPad says that it's a Mac, but no Mac has a touch screen. */
export function nameOf(userAgent: string, touchPoints: number): string {
  if (/iPhone|iPod/.test(userAgent)) return "iPhone";
  const isMac = userAgent.includes("Macintosh");
  if (userAgent.includes("iPad") || (isMac && touchPoints > 1)) return "iPad";
  const find = (names: readonly (readonly [string, string])[]) =>
    names.find(([part]) => userAgent.includes(part))?.[1];
  const system = find(SYSTEMS);
  return `${find(BROWSERS) ?? "Browser"}${system ? ` on ${system}` : ""}`;
}

const isApplePhone = (name: string) => name === "iPhone" || name === "iPad";

/** Whether this is an iPhone or iPad with the site opened from its Home Screen. */
export const isOnAppleHomeScreen = () =>
  "standalone" in navigator && navigator.standalone === true;

/** As the server makes it, in db/devices.ts, from the address in its usual form. */
async function idOf(address: string): Promise<string> {
  const bytes = new TextEncoder().encode(new URL(address).href);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function findSubscription(): Promise<PushSubscription | undefined> {
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  return subscription ?? undefined;
}

/** The ID of the device that this browser is, if notifications were ever turned on in it. */
export async function findOwnId(): Promise<string | undefined> {
  const subscription = await findSubscription();
  return subscription && idOf(subscription.endpoint);
}

/** What this browser can do. */
export type Here =
  /** An iPhone only allows notifications to a site on its Home Screen. */
  | { can: "from the Home Screen"; name: string }
  | { can: "never"; name: string }
  /** The owner said no when the browser asked, and it doesn't ask twice. */
  | { can: "not allowed"; name: string }
  | { can: "yes"; name: string; id: string | undefined };

export async function lookHere(): Promise<Here> {
  const name = nameOf(navigator.userAgent, navigator.maxTouchPoints);
  if (isApplePhone(name) && !isOnAppleHomeScreen()) {
    return { can: "from the Home Screen", name };
  }
  const isAble =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  if (!isAble) return { can: "never", name };
  if (Notification.permission === "denied") return { can: "not allowed", name };
  try {
    return { can: "yes", name, id: await findOwnId() };
  } catch {
    // Some don't let a private window have any.
    return { can: "never", name };
  }
}

/** What the server saves about this browser. */
export interface Subscribed {
  readonly name: string;
  readonly address: string;
  readonly key: string;
  readonly secret: string;
  /** The ID it had until now, if it had one. */
  readonly replaces: string | undefined;
}

/**
 * Has the browser ask the owner, and then take notifications from this site.
 * Call it right from the owner's press, or it doesn't ask. Undefined when they
 * said no. The address is always a new one: an old one may have ended, or be
 * for a key that the site doesn't have any more.
 */
export async function subscribe(
  publicKey: string,
): Promise<Subscribed | undefined> {
  if ((await Notification.requestPermission()) !== "granted") return undefined;
  await navigator.serviceWorker.register(WORKER);
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  await old?.unsubscribe();
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { endpoint: address = "", keys = {} } = subscription.toJSON();
  const { p256dh: key = "", auth: secret = "" } = keys;
  const name = nameOf(navigator.userAgent, navigator.maxTouchPoints);
  const replaces = old ? await idOf(old.endpoint) : undefined;
  return { name, address, key, secret, replaces };
}
