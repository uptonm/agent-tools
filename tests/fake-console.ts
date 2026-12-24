import { PROTECT_KEY, startFakeProtect } from "./fake-protect";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";

/**
 * Stands in for a UniFi console that runs both Network and Protect, behind one
 * address. `at` is where it listens, and its certificate if it has one.
 */
export function startFakeConsole(
  at: { hostname?: string; port?: number; tls?: Bun.TLSOptions } = {},
) {
  const [unifi, protect] = [startFakeUnifi(), startFakeProtect()];
  const state = {
    /** Whether a key for one app opens the other, too. */
    keysOpenBoth: true,
    /** Every key that Protect was asked with. */
    keysForProtect: [] as string[],
  };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    ...at,
    async fetch(request) {
      const { pathname, search } = new URL(request.url);
      const isProtect = pathname.startsWith("/proxy/protect/");
      // The console's own, but only Protect's stand-in has a user there.
      const isSignIn = pathname.startsWith("/api/auth/");
      const headers = new Headers(request.headers);
      const key = headers.get("x-api-key");
      if (key && isProtect) state.keysForProtect.push(key);
      if (state.keysOpenBoth && (key === UNIFI_KEY || key === PROTECT_KEY)) {
        headers.set("x-api-key", isProtect ? PROTECT_KEY : UNIFI_KEY);
      }
      const { address } = isProtect || isSignIn ? protect : unifi;
      return fetch(`${address}${pathname}${search}`, {
        method: request.method,
        headers,
        body: await request.arrayBuffer(),
        redirect: "manual",
      });
    },
  });
  return {
    address: server.url.origin,
    state,
    async stop() {
      await Promise.all([server.stop(true), unifi.stop(), protect.stop()]);
    },
  };
}
