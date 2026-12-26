import { connect, createServer } from "node:net";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { failedWith } from "../processes";
import { git, REPO } from "../repo";
import { findQueue, sandbox } from "../runs";
import { CACHE, checkOut, newWork, skipTypes } from "../versions";
import { count } from "../words";
import { IDLE_EXIT, IDLE_MINUTES, SIGN_IN } from "./door";
import { endAsOne } from "./ending";
import { previewMemory } from "./memory";
import { takePlace } from "./places";
import { STATES } from "./states";

const HELP = `bun run sample: runs the site of this commit with made-up data, to click through it.

  --state <state>     ${STATES.join(", ")}. Without it: in use.
  --minutes <number>  When it stops by itself, 120 at most. Without it: 30.
  --live              The working folder, with next dev. Two live previews per machine.
                      Stops after ${IDLE_MINUTES} minutes without a visit or with Ctrl+C.

It's the site of the pictures in a pull request, with the same data and the same date.
It has no network, so it reaches no real service, and only this machine can open it.`;

const LIVE_PORT = 4310;

const { values: flags } = parseArgs({
  options: {
    state: { type: "string", default: "in use" },
    minutes: { type: "string", default: "30" },
    live: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

/** Lets every program on this machine talk to the site, and no other machine. */
async function listen(socket: string, wanted = 0): Promise<number> {
  const server = createServer((browser) => {
    const site = connect(socket);
    browser.on("error", () => site.destroy());
    site.on("error", () => browser.destroy());
    browser.pipe(site).pipe(browser);
  });
  for (let port = wanted; ; port = wanted === 0 ? 0 : port + 1) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
          server.off("error", reject);
          resolve();
        });
      });
      break;
    } catch (error) {
      if (wanted === 0 || (error as { code?: string }).code !== "EADDRINUSE") {
        throw error;
      }
    }
  }
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("port");
  return address.port;
}

/** What a program says first. Undefined when it ends without a word. */
async function firstLine(output: ReadableStream<Uint8Array>) {
  let text = "";
  for await (const chunk of output) {
    text += Buffer.from(chunk).toString();
    if (text.includes("\n")) return text.split("\n")[0];
  }
}

/** Builds this commit, and keeps its site open for so many minutes. */
const show = (
  work: string,
  commit: string,
  minutes: number,
  place?: ReturnType<typeof takePlace>,
) =>
  endAsOne(work, async ({ end, follow }) => {
    const live = place !== undefined;
    const folder = live ? REPO : join(work, "version");
    if (!live) {
      await checkOut(commit, folder);
      await skipTypes(folder);
    }

    // Only getting it ready is heavy, so its turn is over once the site is there.
    const turn = follow(
      Bun.spawn([...findQueue(work), "sh", "-c", "echo; exec cat"], {
        ...{ detached: true, stdin: "pipe", stdout: "pipe", stderr: "ignore" },
      }),
    );
    await firstLine(turn.stdout);
    const [socket, log] = [join(work, "door"), join(work, "log")];
    const stay = [join(import.meta.dir, "stay.ts"), folder, socket];
    const writes = live ? [REPO] : [];
    const site = follow(
      Bun.spawn(
        [
          ...(live ? await previewMemory() : []),
          ...(await sandbox(work, writes)),
          "bun",
          ...stay,
          flags.state,
          ...(live ? ["live"] : []),
        ],
        {
          ...{ cwd: work, detached: true },
          stdio: ["ignore", "pipe", Bun.file(log)],
        },
      ),
    );
    const said = await firstLine(site.stdout);
    if (!said) throw await failedWith(log);
    turn.stdin.end();
    for (const problem of JSON.parse(said)) {
      console.log(`This didn't work: ${problem}`);
    }

    const port = await listen(socket, live ? LIVE_PORT : 0);
    const address = `http://localhost:${port}${SIGN_IN}`;
    if (live) {
      place.ready(address);
      console.log(`
Open this, and you're signed in as the owner:

  ${address}

Clerk's own files aren't in it. So "Sign out" does nothing, and the browser's console names two that don't load.
It stops after ${IDLE_MINUTES} minutes without a visit or with Ctrl+C.`);
    } else {
      const time = count(minutes, "minute");
      const until = new Date(Date.now() + minutes * 60_000);
      setTimeout(() => end(`Stopped after ${time}.`), minutes * 60_000);
      console.log(`
Open this, and you're signed in as the owner:

  ${address}

Clerk's own files aren't in it. So "Sign out" does nothing, and the browser's console names two that don't load.
It stops after ${time}, at ${until.toTimeString().slice(0, 5)}, or with Ctrl+C.`);
    }
    const code = await site.exited;
    await end(
      live && code === IDLE_EXIT
        ? `Stopped after ${IDLE_MINUTES} minutes without a visit.`
        : "The site stopped by itself.",
    );
  });

async function run() {
  if (flags.help) return console.log(HELP);
  const minutes = Number(flags.minutes);
  if (!flags.live && !(minutes > 0 && minutes <= 120)) {
    throw new Error("--minutes takes a number up to 120.");
  }
  if (!STATES.some((state) => state === flags.state)) {
    throw new Error(`--state is one of these: ${STATES.join(", ")}.`);
  }
  if (flags.live) {
    const branch =
      (await git("branch", "--show-current")) ||
      `detached at ${await git("rev-parse", "--short", "HEAD")}`;
    const place = takePlace(join(CACHE, "live-preview"), {
      folder: REPO,
      branch,
      state: flags.state,
    });
    try {
      console.log(
        `Starting the site of this folder. It stops after ${IDLE_MINUTES} minutes without a visit. The first look takes a moment, and longer while other heavy work runs.`,
      );
      await show(await newWork(), "", minutes, place);
    } finally {
      place.release();
    }
    return;
  }
  const commit = await git("rev-parse", "HEAD");
  if (await git("status", "--porcelain")) {
    console.log("What you haven't committed isn't in it.");
  }
  console.log(
    "Building the site. That takes a few minutes, and longer while other heavy work runs.",
  );
  await show(await newWork(), commit, minutes);
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // At once, so that nothing it started goes on.
  process.exit(1);
}
