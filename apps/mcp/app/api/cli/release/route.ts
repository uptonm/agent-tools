import { cliDownloadAskSchema } from "@agent-tools/internal";
import { resolveAnyMachine, signedOut } from "../../../../auth/caller";
import { cliDownload, newestRelease } from "../../../../connect/cli-release";
import { attempt } from "../../../../server/attempt";

/** The newest release's number, for a signed-in machine. */
export async function GET(request: Request): Promise<Response> {
  if (!(await resolveAnyMachine(request))) return signedOut();
  return Response.json(await attempt(newestRelease));
}

/** Where a signed-in machine downloads it. */
export async function POST(request: Request): Promise<Response> {
  if (!(await resolveAnyMachine(request))) return signedOut();
  const body = await request.json().catch(() => undefined);
  const ask = cliDownloadAskSchema.safeParse(body);
  if (!ask.success) return new Response("Bad request", { status: 400 });
  return Response.json(await attempt(() => cliDownload(ask.data.platform)));
}
