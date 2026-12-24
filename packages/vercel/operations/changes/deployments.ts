import { type Plan, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../../connect";
import { metaSchema } from "../commit";
import { deploymentPath } from "../deployment-path";
import { readyStateSchema } from "../deployment-state";
import { timestampSchema } from "../timestamp";
import { describeDeployment, lines } from "./describe";
import { openProject, projectPath, refuse } from "./open-project";

const deploymentSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  readyState: readyStateSchema,
  /** Null for a preview, and for an environment that the team made itself. */
  target: z.string().nullish().default(null),
  customEnvironment: z.object({ id: z.string(), slug: z.string() }).nullish(),
  meta: metaSchema,
  createdAt: timestampSchema,
});

async function openDeployment(context: VercelContext, idOrUrl: string) {
  const deployment = await context.client.get(
    deploymentPath("v13", idOrUrl),
    {},
    deploymentSchema,
  );
  const opened = await openProject(context, deployment.projectId);
  return { ...opened, deployment, what: describeDeployment(deployment) };
}

const createdSchema = z.object({
  id: z.string(),
  url: z.string().nullish().default(null),
  readyState: readyStateSchema,
});

export async function planRedeploy(
  context: VercelContext,
  idOrUrl: string,
  forProduction: boolean,
): Promise<Plan> {
  const { project, deployment, label, addresses, live, what } =
    await openDeployment(context, idOrUrl);
  const { target, customEnvironment } = deployment;
  const isProduction = forProduction || target === "production";
  const environment = isProduction
    ? "production"
    : (customEnvironment?.slug ?? target ?? "preview");
  const goesLive = project.autoAssignCustomDomains !== false;
  return {
    description: lines(
      `This builds a deployment of ${label} again, for ${environment}: ${what}.`,
      isProduction &&
        (goesLive
          ? `When the build succeeds, it goes live at ${addresses}.`
          : "It doesn't go live by itself: the project waits until somebody promotes it."),
      isProduction ? live : "What's live now stays as it is.",
    ),
    async apply() {
      const created = await context.client.change({
        method: "POST",
        path: "/v13/deployments",
        // Without it, Vercel may answer with the deployment that's there.
        query: { forceNew: "1" },
        body: {
          ...{ name: project.name, project: project.id },
          deploymentId: deployment.id,
          ...(isProduction
            ? { target: "production" }
            : customEnvironment
              ? { customEnvironmentSlugOrId: customEnvironment.id }
              : target && { target }),
        },
        response: createdSchema,
        needs: "Deployments",
      });
      const { id, url, readyState } = created;
      return { id, project: project.name, url, state: readyState, environment };
    },
  };
}

/** Points production at a build that's there already, forwards or back. */
async function planSwitch(
  context: VercelContext,
  idOrUrl: string,
  { version, verb, note }: { version: string; verb: string; note?: string },
): Promise<Plan> {
  const { project, deployment, label, addresses, live, what } =
    await openDeployment(context, idOrUrl);
  if (deployment.readyState !== "ready") {
    throw refuse(
      `${deployment.id} can't go live: its state is ${deployment.readyState}.`,
    );
  }
  if (deployment.target !== "production") {
    throw refuse(
      `${deployment.id} wasn't built for production. To take it live, build it again with vercel_redeploy and forProduction.`,
    );
  }
  return {
    description: lines(
      `This takes another deployment of ${label} live, at ${addresses}: ${what}.`,
      live,
      note,
    ),
    async apply() {
      await context.client.change({
        method: "POST",
        path: projectPath(
          version,
          project.id,
          `/${verb}/${pathPart(deployment.id)}`,
        ),
        needs: "Deployments and Projects",
      });
      return {
        project: project.name,
        deployment: deployment.id,
        before: project.targets?.production?.id ?? null,
      };
    },
  };
}

export const planPromotion = (context: VercelContext, idOrUrl: string) =>
  planSwitch(context, idOrUrl, { version: "v10", verb: "promote" });

export const planRollback = (context: VercelContext, idOrUrl: string) =>
  planSwitch(context, idOrUrl, {
    ...{ version: "v1", verb: "rollback" },
    note: "After that, new builds don't go live by themselves until one is promoted.",
  });

const FINISHED = ["ready", "error", "canceled"];

export async function planCancel(
  context: VercelContext,
  idOrUrl: string,
): Promise<Plan> {
  const { project, deployment, label, what } = await openDeployment(
    context,
    idOrUrl,
  );
  if (FINISHED.includes(deployment.readyState)) {
    throw refuse(
      `${deployment.id} isn't being built any more: its state is ${deployment.readyState}.`,
    );
  }
  return {
    description: `This stops a build of ${label}, for ${deployment.target ?? "preview"}: ${what}.`,
    async apply() {
      const { readyState } = await context.client.change({
        method: "PATCH",
        path: `${deploymentPath("v12", deployment.id)}/cancel`,
        response: z.object({ readyState: readyStateSchema }),
        needs: "Deployments",
      });
      return { project: project.name, id: deployment.id, state: readyState };
    },
  };
}

export async function planDeploymentRemoval(
  context: VercelContext,
  idOrUrl: string,
): Promise<Plan> {
  const { project, deployment, label, live, what } = await openDeployment(
    context,
    idOrUrl,
  );
  if (deployment.id === project.targets?.production?.id) {
    throw refuse(
      `${deployment.id} is live in ${label}. Take another one live first.`,
    );
  }
  return {
    description: lines(
      `This deletes a deployment of ${label}: ${what}. It can't be undone, and nobody can roll back to it any more.`,
      live,
    ),
    async apply() {
      await context.client.change({
        method: "DELETE",
        path: deploymentPath("v13", deployment.id),
        needs: "Deployments",
      });
      return { project: project.name, deleted: deployment.id };
    },
  };
}
