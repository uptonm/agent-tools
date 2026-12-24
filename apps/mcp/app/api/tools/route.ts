import { resolveMachine } from "../../../auth/caller";
import { offeredToolboxes } from "../../../calls/run-tool";

export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (caller instanceof Response) return caller;
  // A machine is its owner, so it gets every tool, also of Agent Tools itself.
  const offered = await offeredToolboxes(caller.userId);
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
