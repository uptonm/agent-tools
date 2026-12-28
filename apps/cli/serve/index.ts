import { networkInterfaces } from "node:os";
import {
  daemonCapabilities,
  HOME_BOX_PATHS,
  HOME_BOX_PORT,
  type HomeBoxAsk,
  type HomeBoxRefusal,
  needs,
  sealReply,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { readFlags } from "../args";
import { pageOf } from "../home-connection/names";
import { getHomeBoxTokens } from "../hosted-app";
import { readLogin, signedOut } from "../saved-login";
import { release } from "../version";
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
    case "relay":
      return "T3 relay";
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
  const flags = readFlags(argv, {
    port: { type: "string" },
    capabilities: { type: "string" },
  });
  const port = Number(flags.port ?? HOME_BOX_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new ToolError("invalid_input", "--port must be a port number.");
  }
  const login = await readLogin();
  if (!login) throw new ToolError("signed_out", signedOut());
  const parsed = daemonCapabilities.safeParse(
    flags.capabilities?.split(",") ?? [],
  );
  if (!parsed.success)
    throw new ToolError(
      "invalid_input",
      "Unknown or duplicate daemon capability.",
    );
  const report = flags.capabilities
    ? { capabilities: parsed.data, code: codeId, release: release ?? null }
    : undefined;
  const fetchTokens = () => getHomeBoxTokens(login, report);
  if (report) {
    await fetchTokens();
    setInterval(() => {
      void fetchTokens().catch(() => console.log("Daemon heartbeat failed."));
    }, 60_000).unref();
  }
  const lock = createLock(async () => (await fetchTokens()).token ?? undefined);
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
      const required = needs(ask);
      if (!report && ask.kind === "relay") return refuse("version", 404);
      if (
        report &&
        ((required && !report.capabilities.includes(required)) ||
          (await fetchTokens()).token !== opened.token)
      )
        return refuse("token", 401);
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
  await keepTunnelOpen(fetchTokens);
}
