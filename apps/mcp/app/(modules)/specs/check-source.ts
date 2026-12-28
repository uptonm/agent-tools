"use server";

import { requireOwner } from "../../../auth/clerk";
import { checkSpecs } from "../../../repo-texts/specs";

/** The active Specs page checks the shared copy through the existing owner path. */
export async function checkGitHub() {
  const owner = await requireOwner();
  const { checkedAt } = await checkSpecs(owner, { isLive: true });
  return checkedAt;
}
