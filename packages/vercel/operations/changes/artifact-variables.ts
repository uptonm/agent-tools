import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { connect, type VercelContext } from "../../connect";
import { ENVIRONMENTS, envVarsSchema } from "../env-vars";
import { eachItem } from "../pages";
import { projectPath } from "./open-project";

export { ENVIRONMENTS } from "../env-vars";
export const ARTIFACT_PROJECT = "agent-tools";
export const ARTIFACT_VARIABLES = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
] as const;
type Name = (typeof ARTIFACT_VARIABLES)[number];
const NAMES: readonly string[] = ARTIFACT_VARIABLES;
const NEEDS = "Project Environment Variables";

const createdSchema = z.object({ failed: z.array(z.unknown()) });

/** Provider errors may echo a submitted secret. Only this fixed text is surfaced. */
async function vercel<T>(run: () => Promise<T>, failure: string): Promise<T> {
  try {
    return await run();
  } catch {
    throw new ToolError("upstream", failure);
  }
}

function artifactVariables({ client }: VercelContext, projectId: string) {
  const path = projectPath("v10", projectId, "/env");
  const list = () =>
    vercel(
      () =>
        Array.fromAsync(
          eachItem(async (until) => {
            const { envs, pagination } = await client.get(
              path,
              { until },
              envVarsSchema,
            );
            return {
              items: envs.filter(({ name }) => NAMES.includes(name)),
              pagination: pagination ?? {},
            };
          }),
        ),
      "Vercel didn't list the artifact variables. Check that the connector can reach agent-tools and read Project Environment Variables.",
    );
  const commentOf = (attempt: string) =>
    `Agent Tools artifact provisioning ${attempt}`;
  return {
    async checkEmpty() {
      const existing = await list();
      const names = NAMES.filter((name) =>
        existing.some((each) => each.name === name),
      );
      if (names.length) {
        throw new ToolError(
          "invalid_input",
          `Already on Vercel: ${names.join(", ")}. No variables were replaced and no token was created. Vercel doesn't disclose the lengths of existing secrets.`,
        );
      }
    },
    async store(attempt: string, values: Record<Name, string>) {
      const comment = commentOf(attempt);
      const { failed } = await vercel(
        () =>
          client.change({
            method: "POST",
            path,
            body: ARTIFACT_VARIABLES.map((key) => ({
              key,
              value: values[key],
              type: "sensitive",
              target: ENVIRONMENTS,
              comment,
            })),
            response: createdSchema,
            needs: NEEDS,
            sealed: true,
          }),
        "Vercel didn't confirm creating the artifact secrets. Check for Read and write access to Project Environment Variables and that the project accepts one Secret across all three environments.",
      );
      const saved = await list();
      const complete =
        failed.length === 0 &&
        saved.length === ARTIFACT_VARIABLES.length &&
        ARTIFACT_VARIABLES.every((name) =>
          saved.some(
            (variable) =>
              variable.name === name &&
              variable.comment === comment &&
              (variable.visibility === "secret" ||
                variable.type === "sensitive") &&
              (!variable.visibility || variable.visibility === "secret") &&
              variable.gitBranch === null &&
              variable.customEnvironmentIds.length === 0 &&
              variable.environments.length === ENVIRONMENTS.length &&
              ENVIRONMENTS.every((target) =>
                variable.environments.includes(target),
              ),
          ),
        );
      if (!complete)
        throw new ToolError(
          "upstream",
          "Vercel didn't verify all four artifact secrets in Production, Preview and Development.",
        );
    },
    async remove(attempt: string) {
      const comment = commentOf(attempt);
      const made = (await list()).filter(
        (variable) => variable.comment === comment,
      );
      for (const { id } of made) {
        if (!id)
          throw new ToolError(
            "upstream",
            "Vercel didn't identify an artifact variable to remove.",
          );
        await vercel(
          () =>
            client.change({
              method: "DELETE",
              path: projectPath("v9", projectId, `/env/${pathPart(id)}`),
              needs: NEEDS,
              sealed: true,
            }),
          "Vercel didn't confirm removal of an artifact variable.",
        );
      }
    },
  };
}

/** The only exception to the general own-project write guard. This only adds the four fixed keys. */
export async function openArtifactVariables(
  context: Parameters<typeof connect>[0],
  projectId: string,
) {
  const connection = await vercel(
    () => connect(context),
    "Connect Vercel on the Connectors page before provisioning artifact storage.",
  );
  await vercel(
    () =>
      connection.client.get(
        projectPath("v9", projectId),
        {},
        z.object({
          id: z.literal(projectId),
          name: z.literal(ARTIFACT_PROJECT),
        }),
      ),
    "Vercel didn't confirm that the connector can reach this deployment's agent-tools project.",
  );
  return artifactVariables(connection, projectId);
}
