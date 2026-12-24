/**
 * Stands in for a Cloudflare Tunnel behind Cloudflare Access. Follows
 * Cloudflare's docs: without a valid service token a visitor is sent to a login
 * page, a tunnel that's down is a 530 with error 1033, and a tunnel with
 * nothing behind it is a 502.
 */
export function startFakeCloudflare(servePort: number) {
  const accessTokens = new Map([["first.access", "first-secret"]]);
  const seen: { headers: string; body: string }[] = [];
  const state = {
    tunnel: "up" as "up" | "down" | "silent" | "drops",
    accessDelayMs: 0,
    /** How Access refuses: its login page, or a page of its own. */
    refusal: "login" as "login" | "page",
    /** Turn off to forget to put Access in front. */
    hasAccess: true,
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { headers, method, url } = request;
      const id = headers.get("cf-access-client-id") ?? "";
      const secret = headers.get("cf-access-client-secret");
      await Bun.sleep(state.accessDelayMs);
      if (state.hasAccess && (!secret || accessTokens.get(id) !== secret)) {
        return state.refusal === "login"
          ? Response.redirect("https://team.cloudflareaccess.com/login")
          : new Response("<title>Forbidden ・ Cloudflare Access</title>", {
              status: 403,
            });
      }
      if (state.tunnel === "silent") await new Promise(() => {});
      if (state.tunnel === "down") {
        return new Response("error code: 1033", { status: 530 });
      }
      const body = await request.text();
      seen.push({ headers: JSON.stringify([...headers]), body });
      try {
        const answer = await fetch(
          `http://127.0.0.1:${servePort}${new URL(url).pathname}`,
          { method, body: method === "GET" ? undefined : body },
        );
        // As when `serve` dies halfway: it ran, but the answer is lost.
        if (state.tunnel === "drops") throw new Error("Lost.");
        return answer;
      } catch {
        return new Response("Bad gateway", { status: 502 });
      }
    },
  });
  return {
    address: server.url.origin,
    accessTokens,
    /** Everything Cloudflare could read on its way through. */
    seen,
    state,
    stop: () => server.stop(true),
  };
}
