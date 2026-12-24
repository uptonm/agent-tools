import { catalog } from "@agent-tools/catalog";
import { resolveCaller, signedOut } from "../../../auth/caller";

export async function GET(request: Request): Promise<Response> {
  if (!(await resolveCaller(request))) return signedOut();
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
