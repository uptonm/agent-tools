import { realpath } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import { download } from "../../download";
import { getDownload } from "../../hosted-app";
import { platform } from "../../platform";
import { replaceFile } from "../../replace-file";
import type { SavedLogin } from "../../saved-login";
import type { RootEvent } from "../events";
import { checkMayReplace, releaseOf } from "../look/present";
import { CLI_FILE } from "../names";
import { findOtherWriters } from "../other-writers";
import { ownerOf, readRecord } from "../record";
import { noteUpgrade } from "./notes";
import { awaitUpgradedService } from "./steps/service";

/** Replaces the service's CLI with the newest release, and waits until the service runs that. */
export async function upgrade(
  login: SavedLogin,
  emit: (event: RootEvent) => void,
): Promise<void> {
  // The real file, so a link to it keeps working.
  const file = await realpath(CLI_FILE);
  const open = await findOtherWriters(file, 0);
  if (open) {
    throw new ToolError(
      "invalid_input",
      `Others than root can change ${open}, so nothing was changed.`,
    );
  }
  const release = await releaseOf(file);
  checkMayReplace(await ownerOf(CLI_FILE, await readRecord()), release);
  const newest = await getDownload(login, platform());
  // Never go back.
  if (newest.release <= (release ?? 0)) return;
  await replaceFile(file, {
    ...newest,
    read: () => download(newest.url),
    prepare: (next) => noteUpgrade(file, newest.sha256, next),
  });
  emit({ event: "done", step: "cli", text: `agent-tools v${newest.release}` });
  const text = await awaitUpgradedService();
  emit({ event: "done", step: "start", text });
}
