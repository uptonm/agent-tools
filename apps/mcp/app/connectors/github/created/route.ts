import { claimCreatedApp, installUrl } from "@agent-tools/github";
import { redirect } from "next/navigation";
import { createState, isStateValid } from "../../../../auth/callback-state";
import { requireOwner } from "../../../../auth/clerk";
import { noticePath } from "../../notice";
import { BAD_STATE, NOT_CREATED } from "../notices";
import { saveApp } from "../save-app";

/** GitHub sends the owner here with a one-time code for the App they just made. */
export async function GET(request: Request): Promise<Response> {
  const userId = await requireOwner();
  const { searchParams } = new URL(request.url);
  if (!isStateValid(userId, "github-create", searchParams.get("state"))) {
    redirect(noticePath(userId, BAD_STATE));
  }
  const app = await claimCreatedApp(searchParams.get("code") ?? "").catch(
    () => undefined,
  );
  if (!app) redirect(noticePath(userId, NOT_CREATED));
  await saveApp(userId, app.credential);
  const state = createState(userId, "github-install");
  redirect(installUrl(app.slug, state));
}
