import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { openNotification } from "../../../../../db/notifications";
import { notificationRequestExists } from "../../../../../decisions/notification-requests";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await requireOwner();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const path = await openNotification({ userId, id });
  if (!path) notFound();
  // Pushes can only open the app’s own inbox or queue.
  if (path === "/tasks" || path === "/notifications") redirect(path);
  const request = z
    .uuid()
    .safeParse(path.match(/^\/approvals\/([^/]+)$/)?.[1]).data;
  if (!request) notFound();
  if (!(await notificationRequestExists(userId, request)))
    redirect("/approvals");
  redirect(`/approvals/${request}`);
}
