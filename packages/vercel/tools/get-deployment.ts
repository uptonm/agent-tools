import { z } from "zod";
import { getDeployment } from "../operations/get-deployment";
import { defineVercelTool } from "../vercel-tool";
import { deploymentRef } from "./inputs";

export const getDeploymentTool = defineVercelTool({
  name: "vercel_get_deployment",
  description:
    "Get one Vercel deployment: state, why it failed, commit, aliases, creator, and when it was created, built and ready.",
  effect: "read",
  input: z.strictObject({ deployment: deploymentRef }),
  run: ({ deployment }, { client }) => getDeployment(client, deployment),
});
