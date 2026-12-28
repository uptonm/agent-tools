import { requireOwner } from "../../../auth/clerk";
import { isLivePageName, moduleVersion } from "../../../db/page-versions";
import { readPause } from "../../../db/pause";
import { pageVersion } from "../../../decisions/look";
import { countWaiting } from "../../../inbox/count";

/** The same session and count as the frame. No page render, cleanup or provider calls. */
export async function GET(request: Request) {
  const userId = await requireOwner();
  const page = new URL(request.url).searchParams.get("page");
  const checkedAt = Date.now();
  const [waiting, version, pause] = await Promise.all([
    countWaiting(userId),
    page === "tasks" || page === "approvals"
      ? pageVersion(userId, page)
      : isLivePageName(page)
        ? moduleVersion(userId, page)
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
