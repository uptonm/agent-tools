import { redirect } from "next/navigation";
import { attempt } from "../../../../attempt";
import { isStateValid } from "../../../../auth/callback-state";
import { requireOwner } from "../../../../auth/clerk";
import { findConnector } from "../../../../check-connector";
import { saveServerApp } from "../../../../db/server-apps";
import { noticePath } from "../../../connectors/notice";
import { creationStep } from "../../creation-step";

/** A service sends the owner here with a one-time code for the app they just made. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ service: string }> },
): Promise<Response> {
  const userId = await requireOwner();
  const connector = findConnector((await params).service);
  const creation = connector?.connection?.app?.creation;
  if (!connector || !creation) {
    return new Response("Not found", { status: 404 });
  }
  const { service, label } = connector;
  const { searchParams } = new URL(request.url);
  if (!isStateValid(userId, creationStep(service), searchParams.get("state"))) {
    redirect(
      noticePath(
        userId,
        "That didn't come from a button on Server setup, or it took over an hour. Try again there.",
      ),
    );
  }
  const saved = await attempt(async () =>
    saveServerApp(
      service,
      await creation.claim(searchParams.get("code") ?? ""),
    ),
  );
  redirect(
    noticePath(
      userId,
      saved.ok
        ? `The ${label} app is ready. Now press Connect ${label}.`
        : `${label} didn't hand over the new app. Delete it there if it exists, then try again on Server setup.`,
    ),
  );
}
