import { ToolError } from "@agent-tools/internal";

/**
 * Opens the Cloudflare Tunnel that the hosted app made, with `cloudflared` as a
 * child process. A tunnel that the owner made by hand runs on its own.
 */

/** Looks for a tunnel for half an hour. Looking for ever would keep the hosted app's database awake. */
const LOOK_EVERY_MS = 15_000;
const LOOKS = 120;
/** Before trying again after a failure: doubles up to the longest, and starts over once cloudflared ran for that long. */
const SHORTEST_WAIT_MS = 5_000;
const LONGEST_WAIT_MS = 5 * 60_000;
/** How often to ask cloudflared itself, on this machine, whether it's connected. */
const CHECK_EVERY_MS = 15_000;
const CHECK_TIMEOUT_MS = 2_000;
/** How often to ask the hosted app while connected, whether this machine is still signed in. Seldom: it wakes its database. */
const ASK_EVERY_MS = 6 * 60 * 60_000;

const NOT_INSTALLED =
  "cloudflared isn't installed, so the tunnel can't open. Install it as in docs/setup.md, then restart agent-tools serve.";

interface Tokens {
  token: string | null;
  /** Null for a tunnel that was made by hand. Undefined from a hosted app that is older than this. */
  tunnelToken: string | null | undefined;
}

/** Undefined when the hosted app can't say right now. */
async function ask(
  fetchTokens: () => Promise<Tokens>,
): Promise<Tokens | "signed out" | undefined> {
  try {
    return await fetchTokens();
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    console.log(error.message);
    return error.code === "signed_out" ? "signed out" : undefined;
  }
}

/** Runs until there's nothing left to do for it: no tunnel of ours, or no cloudflared. */
export async function keepTunnelOpen(
  fetchTokens: () => Promise<Tokens>,
): Promise<void> {
  // Stopped this way, a process skips "exit", which takes cloudflared along.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => process.exit());
  }
  let looksLeft = LOOKS;
  let wait = SHORTEST_WAIT_MS;
  async function rest() {
    await Bun.sleep(wait);
    wait = Math.min(wait * 2, LONGEST_WAIT_MS);
  }
  for (;;) {
    const tokens = await ask(fetchTokens);
    if (tokens === "signed out") return;
    if (!tokens) {
      await rest();
      continue;
    }
    if (tokens.tunnelToken) {
      looksLeft = LOOKS;
      const openedAt = Date.now();
      const ending = await runCloudflared(tokens.tunnelToken, fetchTokens);
      if (ending === "not installed") return;
      if (ending === "another tunnel") {
        console.log("The tunnel isn't this machine's any more. Looking again.");
        continue;
      }
      if (Date.now() - openedAt > LONGEST_WAIT_MS) wait = SHORTEST_WAIT_MS;
      console.log(
        `cloudflared stopped. Starting it again in ${wait / 1000} s.`,
      );
      await rest();
      continue;
    }
    // The home box, with a tunnel that was made by hand.
    if (tokens.token && tokens.tunnelToken === null) return;
    looksLeft -= 1;
    if (looksLeft === 0) {
      console.log("Stopped looking for a tunnel. Restart this to look again.");
      return;
    }
    await Bun.sleep(LOOK_EVERY_MS);
  }
}

type Ending = "not installed" | "stopped" | "another tunnel";

/** Returns once cloudflared has ended, by itself or because this box has another tunnel now. */
async function runCloudflared(
  tunnelToken: string,
  fetchTokens: () => Promise<Tokens>,
): Promise<Ending> {
  const program = Bun.which("cloudflared");
  if (!program) {
    console.log(NOT_INSTALLED);
    return "not installed";
  }
  const status = `127.0.0.1:${freePort()}`;
  const child = Bun.spawn(
    [
      program,
      "tunnel",
      "--no-autoupdate",
      // Not the settings of another tunnel on this machine.
      ...["--config", "/dev/null"],
      ...["--metrics", status],
      "run",
      ...["--token-file", "/dev/stdin"],
    ],
    {
      // The token is nowhere else: other programs can read arguments, and the
      // environment is easily logged. As a whole and not as a stream, because
      // cloudflared can't open Bun's stream as a file.
      stdin: Buffer.from(tunnelToken),
      stdout: "inherit",
      stderr: "inherit",
      // Nothing of ours, such as a log level that would show the service token.
      env: {},
    },
  );
  const stop = () => child.kill();
  process.once("exit", stop);
  const isReplaced = await watch(child, status, tunnelToken, fetchTokens);
  if (isReplaced) stop();
  await child.exited;
  process.off("exit", stop);
  return isReplaced ? "another tunnel" : "stopped";
}

/**
 * Returns true once this box has another tunnel, or none, or is signed out, and
 * false once cloudflared has ended. cloudflared itself never gives up on a
 * tunnel that was deleted. Without a connection, the hosted app is asked less
 * and less often: the internet may just be down.
 */
async function watch(
  child: { exited: Promise<number> },
  status: string,
  tunnelToken: string,
  fetchTokens: () => Promise<Tokens>,
): Promise<boolean> {
  const ended = child.exited.then(() => true);
  let checksWithout = 0;
  let nextAsk = 2;
  let askedAt = Date.now();
  for (;;) {
    const pause = Bun.sleep(CHECK_EVERY_MS).then(() => false);
    if (await Promise.race([ended, pause])) return false;
    const isOpen = await isConnected(status);
    if (isOpen) {
      checksWithout = 0;
      nextAsk = 2;
      if (Date.now() - askedAt < ASK_EVERY_MS) continue;
    } else {
      checksWithout += 1;
      if (checksWithout < nextAsk) continue;
      nextAsk *= 2;
    }
    askedAt = Date.now();
    const tokens = await ask(fetchTokens);
    if (tokens === "signed out") return true;
    // The owner removed the home box. The next setup deletes this tunnel, and
    // that's how to notice the new one.
    if (isOpen && tokens?.tunnelToken === null) continue;
    // It can't say, or doesn't know about tunnels yet.
    if (tokens?.tunnelToken === undefined) continue;
    if (tokens.tunnelToken !== tunnelToken) return true;
  }
}

/** What cloudflared says about itself. */
async function isConnected(status: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(CHECK_TIMEOUT_MS);
    return (await fetch(`http://${status}/ready`, { signal })).ok;
  } catch {
    return false;
  }
}

function freePort(): number {
  const listener = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: { data() {} },
  });
  const { port } = listener;
  listener.stop(true);
  return port;
}
