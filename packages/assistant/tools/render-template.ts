import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { renderTemplate } from "../operations/templates";

export const renderTemplateTool = defineAssistantTool({
  name: "assistant_render_template",
  description:
    "Have Home Assistant work out a Jinja template, such as {{ states('sensor.outside') }}, and return the text. Refuses one that looks at a password.",
  effect: "read",
  input: z.strictObject({
    template: z.string().min(1).describe("The Jinja template."),
  }),
  run: async ({ template }, client) => ({
    text: await renderTemplate(client, template),
  }),
});
