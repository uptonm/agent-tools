import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { connect } from "../connect";
import { listUsers } from "../operations/list-users";
import { email, limit } from "./inputs";
export const listUsersTool = defineTool({
  name: "clerk_list_users",
  description:
    "List Clerk Development users and count matches, optionally by exact email.",
  effect: "read",
  input: z.strictObject({
    limit,
    offset: z.int().nonnegative().default(0),
    email,
  }),
  run: async (input, context) =>
    listUsers(await connect(context), input.limit, input.offset, input.email),
});
