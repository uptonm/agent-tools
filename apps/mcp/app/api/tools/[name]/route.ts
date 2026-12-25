import { ANSWER_TOOL, getAnswerInParts } from "../../../../approvals/answer";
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
  // As over MCP: it comes before any tool, and it isn't a call in Activity.
  if (name === ANSWER_TOOL.name) {
    return Response.json(await getAnswerInParts(caller, input));
  }
  return Response.json(await callTool(caller, "cli", name, input));
}
