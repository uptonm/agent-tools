import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { getPage } from "../operations/page";

export const getPageTool = defineKumaTool({
  name: "uptime-kuma_get_page",
  description:
    "Get an Uptime Kuma status page: its title, groups of monitors, incident and maintenance.",
  effect: "read",
  input: z.strictObject({
    slug: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "The page's name in its address: home, for /status/home. uptime-kuma_list_pages has them. Defaults to the one on the Connectors page.",
      ),
  }),
  run: async ({ slug }, { pageSettings }) => ({
    page: getPage(await readBoard(pageSettings(slug))),
  }),
});
