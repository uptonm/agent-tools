import { mayMachineCall } from "../../../access/machine-tools";
import { resolveMachine } from "../../../auth/caller";
import { offeredToolboxes } from "../../../calls/run-tool";

export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (caller instanceof Response) return caller;
  // Also the tools of Agent Tools itself, where a machine may call them.
  const offered = await offeredToolboxes(caller.userId);
  return Response.json({
    tools: offered
      .flatMap(({ tools }) => tools)
      .filter(mayMachineCall)
      .map(({ name, description, effect, returnsFile, inputSchema }) => ({
        name,
        description,
        effect,
        returnsFile,
        inputSchema,
      })),
  });
}
