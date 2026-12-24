import { oldSignIn, tooOld } from "../../../../server/too-old";

export const dynamic = "force-dynamic";

/** Only for CLIs up to v29: see too-old.ts. */
export function GET(): Response {
  return Response.json(oldSignIn());
}

export function POST(): Response {
  return Response.json({ error: tooOld() }, { status: 400 });
}
