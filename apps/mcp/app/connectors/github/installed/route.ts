import { redirect } from "next/navigation";
import { isStateValid } from "../../../../auth/callback-state";
import { requireOwner } from "../../../../auth/clerk";
import { noticePath } from "../../notice";
import { BAD_STATE } from "../notices";

/**
 * GitHub sends the owner here after they install the App. The installation id
 * it adds can be made up, so it's ignored: the page asks GitHub itself.
 */
export async function GET(request: Request): Promise<Response> {
  const userId = await requireOwner();
  const state = new URL(request.url).searchParams.get("state");
  const isValid = isStateValid(userId, "github-install", state);
  redirect(isValid ? "/connectors" : noticePath(userId, BAD_STATE));
}
