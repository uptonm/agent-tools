import { cliSignIn } from "../../../../auth/clerk";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(cliSignIn());
}
