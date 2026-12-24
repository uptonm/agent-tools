import { oldSignInServer } from "../../../../../../too-old";

export const dynamic = "force-dynamic";

/** Only for CLIs up to v28: see too-old.ts. Agents sign in at Clerk. */
export function GET(): Response {
  return Response.json(oldSignInServer());
}
