import { createHash, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import {
  access,
  chmod,
  chown,
  constants,
  open,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  type CliPlatform,
  cliPlatformSchema,
  ToolError,
} from "@agent-tools/internal";
import { getDownload, getNewestRelease } from "./hosted-app";
import { readLogin, SIGNED_OUT } from "./saved-login";
import { hasSkill } from "./skill";
import { release } from "./version";

/** A download that sends nothing for this long has stopped. */
const STALLED_MS = 30_000;
const TRIAL_MS = 30_000;

/** Replaces this CLI with the newest release. Until the last step, the old one stays as it is. */
export async function upgrade(): Promise<void> {
  if (!release) {
    throw new ToolError(
      "invalid_input",
      "This CLI was built by hand, so it can't upgrade itself. Install a release instead.",
    );
  }
  const login = await readLogin();
  if (!login) throw new ToolError("signed_out", SIGNED_OUT);

  const sayUpToDate = () => console.log(`Already up to date: v${release}.`);
  if ((await getNewestRelease(login)) <= release) return sayUpToDate();
  // The real file, so a link to it keeps working.
  const file = await realpath(process.execPath);
  await checkWritable(dirname(file));

  const download = await getDownload(login, platform());
  // A second answer, so it's checked too: never go back.
  if (download.release <= release) return sayUpToDate();
  console.log(`Downloading v${download.release}...`);
  await replace(file, download);
  console.log(`Upgraded from v${release} to v${download.release}.`);
  await renewSkill(file);
}

/** The new release knows what changed in its skill. The upgrade worked, whatever happens here. */
async function renewSkill(file: string): Promise<void> {
  // Root would follow a link in the user's folder, and write over any file.
  if (process.getuid?.() === 0) {
    if (await hasSkill()) {
      console.log(
        "To renew what your agents know about it, run without sudo: agent-tools skill --update",
      );
    }
    return;
  }
  try {
    await Bun.spawn([file, "skill", "--update"], {
      stdout: "ignore",
      stderr: "ignore",
    }).exited;
  } catch {
    // It can't be started. The old skill still says how to look things up.
  }
}

function platform(): CliPlatform {
  const parsed = cliPlatformSchema.safeParse(
    `${process.platform}-${process.arch}`,
  );
  if (parsed.success) return parsed.data;
  throw new ToolError(
    "not_found",
    `There's no release for ${process.platform} on ${process.arch}.`,
  );
}

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

async function checkWritable(folder: string): Promise<void> {
  const isWritable = await access(folder, constants.W_OK).then(
    () => true,
    () => false,
  );
  if (isWritable) return;
  // Root has no login of its own, so it borrows this one.
  const command = `sudo env HOME=${quote(homedir())} ${quote(process.execPath)} upgrade`;
  const advice =
    process.getuid?.() === 0 ? "" : ` To upgrade as root, run:\n${command}`;
  throw new ToolError(
    "invalid_input",
    `You can't write to ${folder}, so nothing was changed.${advice}`,
  );
}

/** Downloads next to the old file, checks the new one, and only then swaps them in one step. */
async function replace(
  file: string,
  { release, url, sha256 }: Awaited<ReturnType<typeof getDownload>>,
): Promise<void> {
  const next = join(dirname(file), `.agent-tools-${randomUUID()}`);
  const stop = () => {
    rmSync(next, { force: true });
    process.exit(1);
  };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const signal of signals) process.once(signal, stop);
  try {
    if ((await save(url, next)) !== sha256) {
      throw new ToolError(
        "upstream",
        "The download doesn't match its checksum, so nothing was changed. Try again.",
      );
    }
    const old = await stat(file);
    // As root, so that the file stays its owner's.
    if (process.getuid?.() === 0) await chown(next, old.uid, old.gid);
    await chmod(next, old.mode & 0o777);
    await checkStarts(next, release);
    await rename(next, file);
  } catch (cause) {
    if (cause instanceof ToolError) throw cause;
    const why = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError("internal", `Nothing was changed: ${why}`, { cause });
  } finally {
    await rm(next, { force: true });
    for (const signal of signals) process.off(signal, stop);
  }
}

/** Saves the download and returns its checksum. */
async function save(url: string, path: string): Promise<string> {
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(), STALLED_MS).unref();
  const hash = createHash("sha256");
  await using file = await open(path, "wx", 0o600);
  for await (const chunk of receive(url, stalled.signal)) {
    timer.refresh();
    hash.update(chunk);
    await file.writeFile(chunk);
  }
  // Or a power cut could leave an empty file behind the new name.
  await file.sync();
  return hash.digest("hex");
}

/** The address is a key while it lasts, so no error may name it. */
async function* receive(url: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok || !response.body) throw new Error();
    yield* response.body;
  } catch {
    throw new ToolError(
      "upstream",
      "The download stopped before it was complete, so nothing was changed. Try again.",
    );
  }
}

/** A file that can't start here would be worse than an old one. */
async function checkStarts(file: string, release: number): Promise<void> {
  const child = Bun.spawn([file, "version"], {
    // Without a login, it only says its name.
    env: { HOME: "/nonexistent" },
    stdout: "pipe",
    stderr: "ignore",
    timeout: TRIAL_MS,
  });
  const [name] = (await new Response(child.stdout).text()).split("\n");
  if (name === `v${release}`) return;
  throw new ToolError(
    "internal",
    `v${release} doesn't start on this machine, so nothing was changed.`,
  );
}
