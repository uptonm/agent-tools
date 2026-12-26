import { signedInAt } from "../../../auth/caller";
import { toolboxesFor } from "../../../calls/toolboxes-for";

export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/tools", request);
  if (caller instanceof Response) return caller;
  // The owner's own sign-in gets every handmade tool, also of Agent Tools itself.
  // An agent gets the ones that it may call. Tools from a service's API aren't in this list yet.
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
