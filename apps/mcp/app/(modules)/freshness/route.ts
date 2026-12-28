import { requireOwner } from "../../../auth/clerk";
import { isLivePageName } from "../../../db/page-versions";
import { readPause } from "../../../db/pause";
import { countWaiting } from "../../../inbox/count";
import { visibleVersion } from "../version";

/** The same session and count as the frame. No page render, cleanup or provider calls. */
export async function GET(request: Request) {
  const userId = await requireOwner();
  const page = new URL(request.url).searchParams.get("page");
  const checkedAt = Date.now();
  const [waiting, version, pause] = await Promise.all([
    countWaiting(userId),
    page === "tasks" || page === "approvals" || isLivePageName(page)
      ? visibleVersion(userId, page)
      : null,
    readPause(userId),
  ]);
  return Response.json(
    { waiting, version, paused: pause !== undefined, checkedAt },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
