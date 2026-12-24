import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listRooms } from "../operations/rooms";
import { domain } from "./inputs";

export const listRoomsTool = defineAssistantTool({
  name: "assistant_list_rooms",
  description:
    "List the rooms in Home Assistant, which it calls areas, each with its floor and the ids of the entities in it. Takes a user who is an administrator.",
  effect: "read",
  input: z.strictObject({ domain }),
  run: (query, client) => listRooms(client, query.domain),
});
