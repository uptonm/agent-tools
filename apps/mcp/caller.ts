export const LOCAL_USER_ID = "local";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Who is calling, or undefined to refuse. Stub until Clerk sign-in exists:
 * only loopback requests get in, so deploying this early exposes nothing.
 */
export function resolveCaller(request: Request): string | undefined {
  const host = request.headers.get("host")?.replace(/:\d+$/, "");
  return host && LOOPBACK.has(host) ? LOCAL_USER_ID : undefined;
}
