/** Stands in for Home Assistant's REST API, at the network's edge. */
export const ASSISTANT_TOKEN = "fake-assistant-token";

interface Call {
  method: string;
  path: string;
  body: unknown;
}

export function startFakeHomeAssistant(
  tls?: { key: string; cert: string } | undefined,
) {
  /** Every request with a good token, in order. */
  const calls: Call[] = [];
  const state = { delayMs: 0 };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    ...(tls && { tls: { key: Bun.file(tls.key), cert: Bun.file(tls.cert) } }),
    async fetch(request) {
      const { pathname, search } = new URL(request.url);
      if (
        request.headers.get("authorization") !== `Bearer ${ASSISTANT_TOKEN}`
      ) {
        return new Response("401: Unauthorized", { status: 401 });
      }
      const text = await request.text();
      const call = {
        method: request.method,
        path: pathname + search,
        body: text === "" ? undefined : JSON.parse(text),
      };
      calls.push(call);
      await Bun.sleep(state.delayMs);
      if (call.method === "GET" && pathname === "/api/config") {
        return Response.json({
          version: "2026.12.1",
          location_name: "Test house",
          time_zone: "Europe/Berlin",
          components: ["light", "automation"],
        });
      }
      if (
        call.method === "POST" &&
        pathname === "/api/services/automation/trigger"
      ) {
        return Response.json([]);
      }
      return new Response("404: Not Found", { status: 404 });
    },
  });
  return {
    address: server.url.origin,
    calls,
    state,
    stop: () => server.stop(true),
  };
}
