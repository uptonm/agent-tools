"use server";

import { requireOwner } from "../../../auth/clerk";
import { appAddress } from "../../../connect/pending";
import { createInstallCode } from "../../../db/install-codes";

/** What to paste on a new machine. Not in an address, so the browser's history doesn't keep the code. */
export async function makeInstallCommand(): Promise<string> {
  await requireOwner();
  const app = await appAddress();
  const code = await createInstallCode();
  return `curl -fsSL ${app}/install.sh | AGENT_TOOLS_CODE=${code} sh -s ${app}`;
}
