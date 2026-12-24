import { z } from "zod";
import { getDomain } from "../operations/get-domain";
import { defineVercelTool } from "../vercel-tool";
import { text } from "./inputs";

export const getDomainTool = defineVercelTool({
  name: "vercel_get_domain",
  description:
    "Get one domain's DNS configuration on Vercel and the project it's attached to. A domain that isn't on a production deployment shows no project.",
  effect: "read",
  input: z.strictObject({
    domain: text().toLowerCase().describe("The domain, such as example.com."),
  }),
  run: ({ domain }, { client }) => getDomain(client, domain),
});
