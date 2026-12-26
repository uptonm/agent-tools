import { answeredCallSchema } from "@agent-tools/internal";
import { signedInAt } from "../../../../../auth/caller";
import { callTool } from "../../../../../calls/call-tool";

/** The same call again, after somebody at the terminal answered a service's question about it. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
): Promise<Response> {
  const caller = await signedInAt("POST /api/tools/[name]/answer", request);
  if (caller instanceof Response) return caller;

  const body = answeredCallSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!body.success) return new Response("Bad request", { status: 400 });
  const { input, ...answered } = body.data;
  const { name } = await params;
  return Response.json(await callTool(caller, "cli", name, input, answered));
}
