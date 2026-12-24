import { signedInAt } from "../../../../auth/caller";
import { callTool } from "../../../../calls/call-tool";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
): Promise<Response> {
  const caller = await signedInAt("POST /api/tools/[name]", request);
  if (caller instanceof Response) return caller;

  const input = await request.json().catch(() => null);
  const { name } = await params;
  return Response.json(await callTool(caller, "cli", name, input));
}
