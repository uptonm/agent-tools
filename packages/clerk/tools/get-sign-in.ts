import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { groupId } from "../calls";
import { connect } from "../connect";
import { getSignIn } from "../operations/get-sign-in";
import { cursor } from "./inputs";
export const getSignInTool = defineTool({
  name: "clerk_get_sign_in",
  description:
    "Read the steps and failure codes of one Clerk Development sign-in or sign-up by group ID.",
  effect: "read",
  input: z.strictObject({ id: groupId, cursor }),
  run: async (input, context) =>
    getSignIn(await connect(context), input.id, input.cursor),
});
