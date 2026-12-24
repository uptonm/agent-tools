import { redirect } from "next/navigation";
import { attempt } from "../../../../../attempt";
import { requireOwner } from "../../../../../auth/clerk";
import { findConnector } from "../../../../../check-connector";
import { wayOf } from "../../../../../connect/connect";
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
  redirect(
    noticePath(
      userId,
      result.ok ? `${connector.label} is connected.` : result.error.message,
    ),
  );
}
