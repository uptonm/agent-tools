import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";

export const renderTemplateTool = defineAssistantTool({
  name: "assistant_render_template",
  description:
    "Have Home Assistant work out a Jinja template, such as {{ states('sensor.outside') }}, and return the text.",
  effect: "read",
  alwaysAsks: true,
  input: z.strictObject({
    template: z.string().min(1).describe("The Jinja template."),
  }),
  action: ({ template }) => `work out the template ${template}`,
  run: async ({ template }, client) => ({
    text: await client.render("/api/template", { template }),
  }),
});
