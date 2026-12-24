import { soundTypeOf } from "@agent-tools/internal";
import { z } from "zod";
import { requireOwner } from "../../../../../../auth/clerk";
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
  const { data: values = {} } = z
    .record(z.string(), z.unknown())
    .safeParse(request?.input);
  const { data: file } = z.base64().safeParse(values[name]);
  if (!file) return new Response("Not found", { status: 404 });
  const bytes = Buffer.from(file, "base64");
  const { extension = "bin" } = soundTypeOf(bytes) ?? {};
  return new Response(bytes, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="request.${extension}"`,
      "x-content-type-options": "nosniff",
    },
  });
}
