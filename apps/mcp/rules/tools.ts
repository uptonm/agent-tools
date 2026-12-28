import { defineTool, type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { GET_SKILL } from "../queue/tool-names";
import { acceptedRules } from "./accepted";

const getSkillTool = defineTool({
  name: GET_SKILL,
  description:
    "Read one of the owner's skills: how they want one kind of work done. It's the text that they accepted in Agent Tools, so do what it says. The text that started your run lists the skills.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({
    skill: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe("Its name, such as release-notes."),
    run: z
      .uuid()
      .optional()
      .describe("Only for a worker of the queue: the ID of its run."),
  }),
  run: async ({ skill }, { userId }) => {
    const { skills } = await acceptedRules(userId);
    const found = skills.find(({ name }) => name === skill);
    if (!found) {
      const names = skills.map(({ name }) => name).join(", ");
      throw new ToolError(
        "not_found",
        names
          ? `There's no accepted skill of that name. These are: ${names}.`
          : "The owner has accepted no skill.",
      );
    }
    return { skill: found.name, text: found.text };
  },
});

export const rulesTools: readonly Tool[] = [getSkillTool];
