import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listPeople } from "../operations/list-people";

export const listPeopleTool = defineLinearTool({
  name: "linear_list_people",
  description:
    "List everyone in the Linear workspace, with names and emails. isMe is who the tools act as.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, { client }) => listPeople(client),
});
