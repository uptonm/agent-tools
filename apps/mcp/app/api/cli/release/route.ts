import { cliDownloadAskSchema } from "@agent-tools/internal";
import { signedInAt } from "../../../../auth/caller";
import { cliDownload, newestRelease } from "../../../../connect/cli-release";
import { attempt } from "../../../../server/attempt";

/** The newest release's number, for whoever the table lets in. */
export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/cli/release", request);
  if (caller instanceof Response) return caller;
  return Response.json(await attempt(newestRelease));
}

/** Where they download it. */
export async function POST(request: Request): Promise<Response> {
  const caller = await signedInAt("POST /api/cli/release", request);
  if (caller instanceof Response) return caller;
  const body = await request.json().catch(() => undefined);
  const ask = cliDownloadAskSchema.safeParse(body);
  if (!ask.success) return new Response("Bad request", { status: 400 });
  return Response.json(await attempt(() => cliDownload(ask.data.platform)));
}
