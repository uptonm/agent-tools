import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import type { NewAgent } from "@agent-tools/internal";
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
  "runsAs" | "inContainer" | "rootBy" | "readsTokenHash"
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

/** Whether `sudo` runs a command without asking for a password. It runs `true`, which does nothing. */
async function sudoAsksNothing(sudo: string | undefined): Promise<boolean> {
  if (!sudo) return false;
  try {
    const run = Bun.spawn([sudo, "-n", "true"], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      timeout: 5_000,
    });
    return (await run.exited) === 0;
  } catch {
    return false;
  }
}

async function rootBy(
  places: Places,
  isContained: boolean,
): Promise<Looked["rootBy"]> {
  // Root in a container isn't root over the machine. Docker's socket in it is.
  if (places.uid === 0 && !isContained) return "root";
  if (await any(places.dockerSockets.map(mayUse))) return "docker";
  if (places.uid !== 0 && (await sudoAsksNothing(places.sudo))) return "sudo";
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
const MOST_HOMES = 50;

/**
 * The hash of a sign-in that could be the owner's and that this user can read:
 * the one that's saved for this user, or one in another user's home.
 */
async function readableSignIn({
  home,
  homes,
}: Places): Promise<string | undefined> {
  const names = await readdir(homes).catch(() => []);
  const files = [
    loginFileIn(home),
    ...names.slice(0, MOST_HOMES).map((name) => loginFileIn(join(homes, name))),
  ];
  for (const file of new Set(files)) {
    const token = await ownersTokenIn(file);
    if (token) return hashOf(token);
  }
  return undefined;
}

export async function look(places: Places = here()): Promise<Looked> {
  const isContained = await inContainer(places);
  return {
    runsAs: userInfo().username,
    inContainer: isContained,
    rootBy: await rootBy(places, isContained),
    readsTokenHash: (await readableSignIn(places)) ?? null,
  };
}
