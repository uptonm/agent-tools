import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { outcome } from "../client";
import { connect } from "../connect";
import { listSignIns } from "../operations/list-sign-ins";
import { cursor, email, limit } from "./inputs";
export const listSignInsTool = defineTool({
  name: "clerk_list_sign_ins",
  description:
    "List Development sign-ins and sign-ups. Email normally matches existing users. Set failure to sign_in.failed or sign_in.rejected to search that event by email even without a user.",
  effect: "read",
  input: z.strictObject({
    limit,
    cursor,
    email,
    status: outcome.optional(),
    failure: z.enum(["sign_in.failed", "sign_in.rejected"]).optional(),
  }),
  run: async (input, context) => listSignIns(await connect(context), input),
});
