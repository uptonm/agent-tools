import { createHash } from "node:crypto";
import { type LivePageName, moduleVersion } from "../../db/page-versions";
import { pageVersion } from "../../decisions/look";

export type PageName = LivePageName | "approvals" | "tasks";

export async function visibleVersion(userId: string, page: PageName) {
  if (page === "approvals" || page === "tasks")
    return pageVersion(userId, page);
  if (page !== "specs" && page !== "notifications")
    return moduleVersion(userId, page);
  const versions = await Promise.all([
    moduleVersion(userId, page),
    pageVersion(userId, "approvals"),
  ]);
  return createHash("md5").update(versions.join(":")).digest("hex");
}
