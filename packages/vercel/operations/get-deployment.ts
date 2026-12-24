import { z } from "zod";
import type { VercelClient } from "../client";
import { commitOf, metaSchema } from "./commit";
import { creatorSchema } from "./creator";
import { deploymentPath } from "./deployment-path";
import { readyStateSchema } from "./deployment-state";
import { timestampSchema } from "./timestamp";

const deploymentSchema = z.object({
  id: z.string(),
  name: z.string().nullish().default(null),
  url: z.string().nullish().default(null),
  readyState: readyStateSchema,
  readySubstate: z.string().nullish().default(null),
  readyStateReason: z.string().nullish().default(null),
  errorCode: z.string().nullish(),
  errorMessage: z.string().nullish(),
  errorStep: z.string().nullish().default(null),
  errorLink: z.string().nullish().default(null),
  target: z.string().nullish().default(null),
  alias: z.array(z.string()).default([]),
  gitSource: z
    .object({ sha: z.string().optional(), ref: z.string().nullish() })
    .nullish(),
  meta: metaSchema,
  creator: creatorSchema,
  createdAt: timestampSchema,
  buildingAt: timestampSchema,
  ready: timestampSchema,
  inspectorUrl: z.string().nullish().default(null),
});

export async function getDeployment(client: VercelClient, idOrUrl: string) {
  const path = deploymentPath("v13", idOrUrl);
  const deployment = await client.get(path, {}, deploymentSchema);
  const { gitSource, meta, createdAt, buildingAt, ready } = deployment;
  const { errorCode: code = null, errorMessage: message = null } = deployment;
  const described = commitOf(meta);
  return {
    id: deployment.id,
    project: deployment.name,
    url: deployment.url,
    state: deployment.readyState,
    readySubstate: deployment.readySubstate,
    stateReason: deployment.readyStateReason,
    /** Why it failed or was canceled. The build log says more. */
    error:
      code || message
        ? {
            ...{ code, message },
            step: deployment.errorStep,
            link: deployment.errorLink,
          }
        : null,
    target: deployment.target,
    aliases: deployment.alias,
    commit: gitSource?.sha
      ? {
          sha: gitSource.sha,
          message: described?.message ?? null,
          ref: gitSource.ref ?? null,
        }
      : described,
    creator: deployment.creator,
    timing: { createdAt, buildingAt, ready },
    inspectorUrl: deployment.inspectorUrl,
  };
}
