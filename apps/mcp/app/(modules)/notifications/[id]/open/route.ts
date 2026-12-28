import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { openNotification } from "../../../../../db/notifications";
import { notificationRequestExists } from "../../../../../decisions/notification-requests";
import { RULES_NOTICE_PATH } from "../../../../../notify/notify";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await requireOwner();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const path = await openNotification({ userId, id });
  if (!path) notFound();
  // Pushes can only open these pages or a request in Approvals.
  if (
    path === "/tasks" ||
    path === "/notifications" ||
    path === RULES_NOTICE_PATH
  )
    redirect(path);
  const request = z
    .uuid()
    .safeParse(path.match(/^\/approvals\/([^/]+)$/)?.[1]).data;
  if (!request) notFound();
  if (!(await notificationRequestExists(userId, request)))
    redirect("/approvals");
  redirect(`/approvals/${request}`);
}
