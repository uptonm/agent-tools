import { addressFields, type Connector } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../../auth/clerk";
import { findConnector } from "../../../../../calls/check-connector";
import { offeredConnectors } from "../../../../../calls/offered";
import { wayOf } from "../../../../../connect/connect";
import { settingsOf } from "../../../../../connect/saved";
import { attempt } from "../../../../../server/attempt";
import { goOnPath } from "../../../../connected/go-on-path";
import { draftPath, pathOf } from "../../draft";
import { noticePath } from "../../notice";
import { nowConnectedPath } from "../../now-connected";

/** Where a service sends the browser back to after its own sign-in page. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ service: string }> },
): Promise<Response> {
  const userId = await requireOwner();
  const connector = findConnector((await params).service);
  const way = connector && wayOf(connector);
  if (!way) {
    return new Response("Not found", { status: 404 });
  }

  const answer = new URL(request.url).searchParams;
  const result = await attempt(() => way.finish(userId, connector, answer));
  if (connector.runsOn === "home-box") {
    redirect(
      result.ok
        ? await nowConnectedPath(userId, connector)
        : await backToSteps(userId, connector, result.error.message),
    );
  }
  // One that this server doesn't offer has no page of its own.
  const hasPage = (await offeredConnectors(userId)).includes(connector);
  const { service, label } = connector;
  const page = noticePath(
    userId,
    hasPage ? pathOf(service) : "/connectors",
    result.ok
      ? { text: `${label} is connected.` }
      : { text: result.error.message, tone: "danger" },
  );
  const next = result.ok && result.output;
  redirect(next ? goOnPath(userId, { label, page, next: String(next) }) : page);
}

/** To the step before the service's page, at the address from before. */
async function backToSteps(userId: string, connector: Connector, text: string) {
  const { service, fields } = connector;
  const tone = "danger";
  const [name = ""] = addressFields(fields);
  const { [name]: address, acceptSelfSigned } = await settingsOf(
    userId,
    connector,
  );
  if (!address) return noticePath(userId, pathOf(service), { text, tone });
  const chosen = { address, isTrusted: acceptSelfSigned !== "yes" };
  return draftPath(userId, { service, text, tone, chosen });
}
