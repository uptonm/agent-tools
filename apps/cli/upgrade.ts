import { access, constants, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { ToolError } from "@agent-tools/internal";
import { download } from "./download";
import { noteUpgrade } from "./home-connection/as-root/notes";
import { getDownload, getNewestRelease } from "./hosted-app";
import { platform } from "./platform";
import { replaceFile } from "./replace-file";
import { readLogin, SIGNED_OUT } from "./saved-login";
import { hasSkill } from "./skill";
import { release } from "./version";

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

  const newest = await getDownload(login, platform());
  // A second answer, so it's checked too: never go back.
  if (newest.release <= release) return sayUpToDate();
  console.log(`Downloading v${newest.release}...`);
  await replaceFile(file, {
    ...newest,
    read: () => download(newest.url),
    prepare: (next) => noteUpgrade(file, newest.sha256, next),
  });
  console.log(`Upgraded from v${release} to v${newest.release}.`);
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

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

async function checkWritable(folder: string): Promise<void> {
  const isWritable = await access(folder, constants.W_OK).then(
    () => true,
    () => false,
  );
  if (isWritable) return;
  // Root has no login of its own, so it borrows this one. It starts where only root can put a file.
  const command = `cd / && sudo env HOME=${quote(homedir())} ${quote(process.execPath)} upgrade`;
  const advice =
    process.getuid?.() === 0 ? "" : ` To upgrade as root, run:\n${command}`;
  throw new ToolError(
    "invalid_input",
    `You can't write to ${folder}, so nothing was changed.${advice}`,
  );
}
