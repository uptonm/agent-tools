import { github, readRelease } from "@agent-tools/github";
import { type CliPlatform, ToolError } from "@agent-tools/internal";
import { serverAppOf } from "./connect/saved";

/** The only repo whose files this app hands out. */
const REPO = "uptonm/agent-tools";

async function readNewest() {
  const newest = await readRelease(await serverAppOf(github), REPO);
  const release = Number(newest.tag.match(/^v(\d+)$/)?.[1]);
  if (!release) {
    throw new ToolError("upstream", `${newest.tag} isn't a CLI release.`);
  }
  return { ...newest, release };
}

/** The number of the newest CLI release. */
export async function newestRelease() {
  const { release } = await readNewest();
  return { release };
}

/** Where to download the newest CLI. Only for someone who may have it: the address needs no sign-in. */
export async function cliDownload(platform: CliPlatform) {
  const { release, addressOf } = await readNewest();
  return { release, ...(await addressOf(`agent-tools-${platform}`)) };
}
