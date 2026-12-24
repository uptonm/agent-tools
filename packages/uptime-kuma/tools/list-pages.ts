import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { withSession } from "../operations/session";

export const listPagesTool = defineKumaTool({
  name: "uptime-kuma_list_pages",
  description:
    "List the public status pages in Uptime Kuma. slug is the name in a page's address. Needs a sign-in.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, context) =>
    withSession(context, async ({ pages }) => ({
      pages: pages.map(({ id: _id, ...page }) => page),
    })),
});
