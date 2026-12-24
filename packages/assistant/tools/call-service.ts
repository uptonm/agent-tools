import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { callServiceStrictly } from "../operations/services";
import { json } from "./inputs";

export const callServiceTool = defineAssistantTool({
  name: "assistant_call_service",
  description:
    "Call any Home Assistant service, such as light.turn_on. This reaches everything Home Assistant can do: unlock, open, disarm, restart. assistant_list_services says what there is and which data it takes. Needs confirm: true.",
  effect: "destructive",
  careful: "Can open a lock",
  input: z.strictObject({
    service: z
      .string()
      .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/, "Must be <domain>.<service>.")
      .describe("The service, as <domain>.<service>."),
    data: json
      .optional()
      .describe('Its data, as a JSON object: {"entity_id":"light.kitchen"}.'),
  }),
  // It can hold a door's code or a message.
  privateInputs: ["data"],
  action: ({ service }) => `call ${service}`,
  run: ({ service, data = {} }, client) =>
    callServiceStrictly(client, service, data),
});
