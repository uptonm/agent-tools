import { ToolError } from "@agent-tools/internal";
import type { GoogleServers } from "../../servers/client";
import {
  findFolder,
  listPermissions,
  type Permission,
} from "../../servers/files";

/** Who somebody with access is: an address, a whole domain, or anybody with the link. */
const nameOf = ({ type, emailAddress, displayName }: Permission) =>
  type === "anyone"
    ? "anybody with the link"
    : (emailAddress ?? displayName ?? "somebody");

/** Everybody but the owner, with what they may do: `ann@example.com (writer)`. */
export async function othersWithAccess(
  google: GoogleServers,
  fileId: string,
): Promise<string[]> {
  const permissions = await listPermissions(google, fileId);
  return permissions
    .filter(({ role }) => role !== "owner")
    .map((permission) => `${nameOf(permission)} (${permission.role})`);
}

/** The top of My Drive, which only the owner sees. */
const TOP = "root";

/**
 * Where to put something new. Whatever is in a folder that others can open is
 * shared with them, and only a tool that always asks may share. So this only
 * takes a folder that's the owner's alone.
 */
export async function privateFolder(
  google: GoogleServers,
  idOrName: string | undefined,
): Promise<string> {
  if (!idOrName) return TOP;
  const { id } = await findFolder(google, idOrName);
  if ((await othersWithAccess(google, id)).length === 0) return id;
  throw new ToolError(
    "invalid_input",
    "Others can open that folder. Make it without a folder first, then put it there with google_drive_move_file, which the owner approves.",
  );
}
