import { redirect } from "next/navigation";
import { attempt } from "../../../../../attempt";
import { requireOwner } from "../../../../../auth/clerk";
import { findConnector } from "../../../../../check-connector";
import { wayOf } from "../../../../../connect/connect";
import { offeredConnectors } from "../../../../../offered";
import { goOnPath } from "../../../../connected/go-on-path";
import { pathOf } from "../../draft";
import { noticePath } from "../../notice";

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
