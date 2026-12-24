import { ToolError } from "@agent-tools/internal";
import { getDownload } from "../../../hosted-app";
import { platform } from "../../../platform";
import { replaceFile } from "../../../replace-file";
import type { SavedLogin } from "../../../saved-login";
import { release } from "../../../version";
import { CLI_FILE } from "../../names";
import { noteCopy } from "../notes";

/**
 * Copies this very CLI, once the hosted app says that its bytes are those of the
 * newest release. The copy itself is checked, so it doesn't matter what happens
 * to the user's file meanwhile.
 */
export async function makeCli(login: SavedLogin): Promise<string> {
  const newest = await getDownload(login, platform());
  if (newest.release !== release) {
    throw new ToolError(
      "invalid_input",
      `v${newest.release} is out, and this is v${release}. Run first: agent-tools upgrade`,
    );
  }
  await replaceFile(CLI_FILE, {
    ...newest,
    // The file that is running, even if its name leads to another one by now.
    read: () => Bun.file("/proc/self/exe").stream(),
    prepare: (next) => noteCopy([newest.sha256], next),
  });
  return `agent-tools v${release}`;
}
