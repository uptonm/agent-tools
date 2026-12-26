import { networkInterfaces } from "node:os";
import {
  HOME_BOX_PATHS,
  HOME_BOX_PORT,
  type HomeBoxAsk,
  type HomeBoxRefusal,
  sealReply,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { readFlags } from "../args";
import { pageOf } from "../home-connection/names";
import { getHomeBoxTokens } from "../hosted-app";
import { readLogin, signedOut } from "../saved-login";
import { answer } from "./answer";
import { codeId } from "./code-id";
import { createLock, MAX_AHEAD_MS } from "./lock";
import { addressesIn } from "./own-network";
import { restartWhenReplaced } from "./replaced";
import { searchOwnNetwork } from "./search";
import { keepTunnelOpen } from "./tunnel";

// A 3 MB file for a device grows when it is wrapped.
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

function nameOf(ask: HomeBoxAsk): string {
  switch (ask.kind) {
    case "hello":
      return "hello";
    case "t3-usage-history":
      return "T3 Code usage history";
    case "call":
      return ask.tool;
    case "check":
      return `check ${ask.service}`;
    case "sign-in":
      return `sign-in ${ask.service} ${ask.step.name}`;
    case "log-in":
    case "find":
    case "look":
    case "api":
      return `${ask.kind} ${ask.service}`;
  }
}

/** One line per request: what was asked and how it went, never what was in it. */
function log(ask: HomeBoxAsk, result: ToolResult, startedAt: number) {
  const name = nameOf(ask);
  const took = Math.round(performance.now() - startedAt);
  const outcome = result.ok ? "ok" : result.error.code;
  console.log(`${new Date().toISOString()} ${name} ${outcome} ${took} ms`);
}

function refuse(refused: HomeBoxRefusal, status: number): Response {
  console.log(`${new Date().toISOString()} refused: ${refused}`);
  return Response.json({ refused }, { status });
}

/** Runs home lab tools for the hosted app until it's stopped. */
export async function serve(argv: string[]): Promise<void> {
  const flags = readFlags(argv, { port: { type: "string" } });
  const port = Number(flags.port ?? HOME_BOX_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new ToolError("invalid_input", "--port must be a port number.");
  }
  const login = await readLogin();
  if (!login) throw new ToolError("signed_out", signedOut());
  const lock = createLock(
    async () => (await getHomeBoxTokens(login)).token ?? undefined,
  );
  // The lock would refuse everything until then.
  await Bun.sleep(MAX_AHEAD_MS);

  const server = Bun.serve({
    // Only cloudflared, on this same machine, can reach it.
    hostname: "127.0.0.1",
    port,
    // A tool's own timeouts are shorter.
    idleTimeout: 60,
    maxRequestBodySize: MAX_REQUEST_BYTES,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method !== "POST" || !HOME_BOX_PATHS.has(pathname)) {
        return refuse("version", 404);
      }
      const opened = await lock.open(await request.text());
      if ("refused" in opened) return refuse(opened.refused, 401);

      const startedAt = performance.now();
      const { ask, id } = opened.request;
      const { known, result } = await answer(
        ask,
        searchOwnNetwork,
        // Looked up each time, because it can move to another network.
        addressesIn(networkInterfaces()),
      );
      log(ask, result, startedAt);
      return new Response(
        sealReply(opened.token, id, { code: codeId, known, result }),
      );
    },
    error: () => new Response("Failed", { status: 500 }),
  });
  console.log(`Listening on http://127.0.0.1:${port}.`);
  void restartWhenReplaced(server);

  const isSetUp = await lock.isSetUp().catch((error) => {
    // The first request asks again.
    console.log(error instanceof ToolError ? error.message : "No answer.");
    return undefined;
  });
  if (isSetUp === true)
    console.log("Ready: Home Connection runs on this machine.");
  if (isSetUp === false) {
    console.log(
      `Home Connection doesn't run on this machine yet. Choose it on ${pageOf(login.app)}`,
    );
  }
  await keepTunnelOpen(() => getHomeBoxTokens(login));
}
