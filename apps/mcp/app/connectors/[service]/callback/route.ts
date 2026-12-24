import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { finishSignIn } from "../../../../browser-sign-in";
import { findConnector } from "../../../../check-connector";
import { finishConnecting } from "../../../../connect-app";
import { noticePath } from "../../notice";

/** Where a service sends the browser back to after its own sign-in page. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ service: string }> },
): Promise<Response> {
  const userId = await requireOwner();
  const connector = findConnector((await params).service);
  if (!connector?.signIn && !connector?.connection) {
    return new Response("Not found", { status: 404 });
  }

  const answer = new URL(request.url).searchParams;
  const finish = connector.connection ? finishConnecting : finishSignIn;
  const result = await finish(userId, connector, answer);
  redirect(
    noticePath(
      userId,
      result.ok ? `${connector.label} is connected.` : result.error.message,
    ),
  );
}
