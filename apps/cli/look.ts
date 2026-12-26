import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { type NewAgent, ToolError } from "@agent-tools/internal";
import { isAgentToken } from "./agent-token";
import { loginFileIn, readSaved } from "./saved-login";

/**
 * What this CLI finds out about where it runs, for the owner to see before
 * they let an agent in. The agent runs the CLI, so all of it is a claim: the
 * hosted app saves when it was said, and never reads "found nothing" as "can't".
 *
 * Looking changes nothing here, and no token leaves the machine: only its hash.
 */
export type Looked = Pick<
  NewAgent,
  "runsAs" | "inContainer" | "rootBy" | "readsTokenHashes"
>;

/** Where to look. Tests put stand-ins here. */
export interface Places {
  /** Files that only exist inside a container. */
  containerMarks: readonly string[];
  /** Docker's sockets. Whoever may write to one can start a container as root over the machine. */
  dockerSockets: readonly string[];
  /** This user's home, and the folder with every user's home in it. */
  home: string;
  homes: string;
  /** The program that becomes root, or undefined when there's none. */
  sudo: string | undefined;
  uid: number;
}

const here = (): Places => ({
  containerMarks: ["/.dockerenv", "/run/.containerenv"],
  dockerSockets: ["/var/run/docker.sock", "/run/docker.sock"],
  home: homedir(),
  homes: dirname(homedir()),
  sudo: Bun.which("sudo") ?? undefined,
  uid: userInfo().uid,
});

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

const any = async (checks: Promise<boolean>[]) =>
  (await Promise.all(checks)).some(Boolean);

async function inContainer({ containerMarks }: Places): Promise<boolean> {
  if (await any(containerMarks.map(exists))) return true;
  const groups = await readFile("/proc/1/cgroup", "utf8").catch(() => "");
  return /docker|kubepods|containerd|lxc/.test(groups);
}

/** A socket that this user may write to. */
async function mayUse(socket: string): Promise<boolean> {
  const file = await stat(socket).catch(() => undefined);
  if (!file?.isSocket()) return false;
  return access(socket, constants.R_OK | constants.W_OK).then(
    () => true,
    () => false,
  );
}

/**
 * Whether `sudo` runs a command without asking for a password. It runs `true`,
 * which does nothing. `before` hears of it first: where this user may not use
 * sudo, the machine may write that down as an attempt.
 */
async function sudoAsksNothing(
  sudo: string | undefined,
  before: () => void,
): Promise<boolean> {
  if (!sudo) return false;
  before();
  try {
    const run = Bun.spawn([sudo, "-n", "true"], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      timeout: 5_000,
      // One that sits through TERM would never end.
      killSignal: "SIGKILL",
    });
    return (await run.exited) === 0;
  } catch {
    return false;
  }
}

async function rootBy(
  places: Places,
  isContained: boolean,
  beforeSudo: () => void,
): Promise<Looked["rootBy"]> {
  // Root in a container isn't root over the machine. Docker's socket in it is.
  if (places.uid === 0 && !isContained) return "root";
  if (await any(places.dockerSockets.map(mayUse))) return "docker";
  if (places.uid !== 0 && (await sudoAsksNothing(places.sudo, beforeSudo))) {
    return "sudo";
  }
  return null;
}

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** The token in a file, when it's one that isn't an agent's. So it could be the owner's. */
async function ownersTokenIn(file: string): Promise<string | undefined> {
  const saved = await readSaved(file).catch(() => undefined);
  return saved && !isAgentToken(saved.token) ? saved.token : undefined;
}

/** More homes than that are no machine of one person. */
const MOST_HOMES = 1000;

/** As many as the hosted app takes. */
const MOST_SIGN_INS = 20;

/**
 * The hashes of the sign-ins that could be the owner's and that this user can
 * read: the one that's saved for this user, and those in other users' homes.
 * All of them, because the first may be an old one, or another app's. The
 * hosted app knows which of them work.
 */
async function readableSignIns({ home, homes }: Places): Promise<string[]> {
  const names = await readdir(homes).catch(() => []);
  const files = new Set([
    loginFileIn(home),
    ...names.slice(0, MOST_HOMES).map((name) => loginFileIn(join(homes, name))),
  ]);
  const found = new Set<string>();
  for (const file of files) {
    if (found.size === MOST_SIGN_INS) break;
    const token = await ownersTokenIn(file);
    if (token) found.add(hashOf(token));
  }
  return [...found];
}

/** Longer than that, and something here doesn't answer, such as a folder on a network. */
const LONGEST_MS = 15_000;

async function lookAt(places: Places, beforeSudo: () => void): Promise<Looked> {
  const isContained = await inContainer(places);
  return {
    runsAs: userInfo().username,
    inContainer: isContained,
    rootBy: await rootBy(places, isContained, beforeSudo),
    readsTokenHashes: await readableSignIns(places),
  };
}

/**
 * Looks, and gives up after a while. It never says less than it found: when
 * the time is up, there's an error and no answer. What still runs then may
 * keep this program from ending, so whoever calls this ends it.
 */
export async function look(
  places: Places = here(),
  beforeSudo: () => void = () => {},
  longestMs = LONGEST_MS,
): Promise<Looked> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new ToolError(
            "internal",
            `Looking at this machine took more than ${longestMs / 1000} seconds, so it stopped. Nothing was asked.`,
          ),
        ),
      longestMs,
    );
  });
  try {
    return await Promise.race([lookAt(places, beforeSudo), tooLong]);
  } finally {
    clearTimeout(timer);
  }
}
