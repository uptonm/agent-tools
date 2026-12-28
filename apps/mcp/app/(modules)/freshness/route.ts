import { requireOwner } from "../../../auth/clerk";
import { pageVersion } from "../../../db/freshness";
import { countWaiting } from "../../../inbox/count";

/** The same session and count as the frame. No page render, cleanup or provider calls. */
export async function GET(request: Request) {
  const userId = await requireOwner();
  const page = new URL(request.url).searchParams.get("page");
  const [waiting, version] = await Promise.all([
    countWaiting(userId),
    page === "tasks" || page === "approvals" ? pageVersion(userId, page) : null,
  ]);
  return Response.json(
    { waiting, version },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
