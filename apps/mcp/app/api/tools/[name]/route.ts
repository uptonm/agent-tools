import { signedInAt } from "../../../../auth/caller";
import { dispatchTool } from "../../../../calls/dispatch-tool";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
): Promise<Response> {
  const caller = await signedInAt("POST /api/tools/[name]", request);
  if (caller instanceof Response) return caller;

  const input = await request.json().catch(() => null);
  const { name } = await params;
  return Response.json(await dispatchTool(caller, "cli", name, input));
}
