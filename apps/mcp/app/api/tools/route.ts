import { resolveMachine } from "../../../auth/caller";
import { offeredConnectors } from "../../../calls/offered";

export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (caller instanceof Response) return caller;
  const offered = await offeredConnectors(caller.userId);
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
