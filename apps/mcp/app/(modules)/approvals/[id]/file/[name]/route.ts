import { soundTypeOf } from "@agent-tools/internal";
import { z } from "zod";
import { fileIn } from "../../../../../../approvals/file-input";
import { requireOwner } from "../../../../../../auth/clerk";
import { findShownTool } from "../../../../../../calls/run-tool";
import { readRequest } from "../../../../../../db/approvals";

/** A file that an agent wants to send, for the owner to check first. Only ever a download, so it can't act as a page of ours. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string; name: string }> },
): Promise<Response> {
  const userId = await requireOwner();
  const { id, name } = await params;
  const request = z.uuid().safeParse(id).success
    ? await readRequest(userId, id)
    : undefined;
  const found = request && (await findShownTool(request.tool));
  const bytes = found && fileIn(found.tool, request.input, name);
  if (!bytes) return new Response("Not found", { status: 404 });
  const { extension = "bin" } = soundTypeOf(bytes) ?? {};
  return new Response(bytes, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="request.${extension}"`,
      "x-content-type-options": "nosniff",
    },
  });
}
