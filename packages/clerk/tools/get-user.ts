import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { userId } from "../calls";
import { connect } from "../connect";
import { getUser } from "../operations/get-user";
export const getUserTool = defineTool({
  name: "clerk_get_user",
  description: "Get a Clerk Development user and how they sign in.",
  effect: "read",
  input: z.strictObject({ id: userId }),
  run: async (input, context) => getUser(await connect(context), input.id),
});
