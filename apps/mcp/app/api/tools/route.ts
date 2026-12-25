import { signedInAt } from "../../../auth/caller";
import { toolboxesFor } from "../../../calls/toolboxes-for";

export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/tools", request);
  if (caller instanceof Response) return caller;
  // A machine is its owner, so it gets every tool, also of Agent Tools itself.
  // An agent gets the ones that it may call, as over MCP.
  const offered = await toolboxesFor(caller);
  return Response.json({
    tools: offered
      .flatMap(({ tools }) => tools)
      .map(({ name, description, effect, returnsFile, inputSchema }) => ({
        name,
        description,
        effect,
        returnsFile,
        inputSchema,
      })),
  });
}
