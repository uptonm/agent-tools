import { catalog } from "@agent-tools/catalog";
import { resolveMachine, signedOut } from "../../../auth/caller";

export async function GET(request: Request): Promise<Response> {
  if (!(await resolveMachine(request))) return signedOut();
  return Response.json({
    tools: catalog.map(
      ({ name, description, effect, returnsFile, inputSchema }) => ({
        name,
        description,
        effect,
        returnsFile,
        inputSchema,
      }),
    ),
  });
}
