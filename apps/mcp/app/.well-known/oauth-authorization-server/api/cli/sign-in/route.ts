import { oldSignInServer } from "../../../../../../server/too-old";

export const dynamic = "force-dynamic";

/** Only for CLIs up to v29: see too-old.ts. Agents sign in at Clerk. */
export function GET(): Response {
  return Response.json(oldSignInServer());
}
