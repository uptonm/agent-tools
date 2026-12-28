import { z } from "zod";
import { requireOwner } from "../../../../../../auth/clerk";
import {
  agentIdentity,
  picturePrefix,
  pictureVersion,
} from "../../../../../../db/agent-profiles";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; version: string }> },
) {
  const userId = await requireOwner();
  const { id, version } = await params;
  if (!z.uuid().safeParse(id).success)
    return new Response(null, { status: 404 });
  const picture = (await agentIdentity(userId, id))?.picture;
  if (!picture || pictureVersion(picture) !== version) {
    return new Response(null, { status: 404 });
  }
  return new Response(
    Buffer.from(picture.slice(picturePrefix.length), "base64"),
    {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
      },
    },
  );
}
