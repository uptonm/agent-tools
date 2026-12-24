import { type Plan, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../../connect";
import {
  type Environment,
  listEnvVars,
  ONLY_OWN,
  type Variable,
} from "../env-vars";
import { lines } from "./describe";
import { openProject, projectPath, refuse } from "./open-project";

const NEEDS = "Project Environment Variables";

const NEXT_DEPLOYMENT = "The site only notices with its next deployment.";

const environmentsOf = ({
  environments,
  customEnvironmentIds,
  gitBranch,
}: Variable) =>
  [
    environments.join(", "),
    customEnvironmentIds.length > 0 &&
      `${customEnvironmentIds.length} of the team's own environments`,
    gitBranch && `only the branch ${gitBranch}`,
  ]
    .filter(Boolean)
    .join(", ");

const since = ({ updatedAt, createdAt }: Variable) =>
  `last changed ${updatedAt ?? createdAt ?? "at an unknown time"}`;

/** For the owner, who may not know how it got there. */
const ORIGINS = {
  "agent-tools": "Agent Tools made it, so Vercel lets it change this one.",
  integration: "An integration on Vercel made it, and may still rely on it.",
  person: undefined,
  vercel: undefined,
};

/** Says no before Vercel does, and before anybody is asked for a yes. */
function checkMayChange({ name, madeBy, canChange }: Variable): void {
  if (canChange) return;
  throw refuse(
    madeBy === "vercel"
      ? `${name} is one of Vercel's own. Change it on Vercel.`
      : `${name} is there already, and Agent Tools didn't make it. ${ONLY_OWN} Change this one on Vercel.`,
  );
}

const isSame = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((each) => other.includes(each));

/** The one that would get a new value, or none when it would be a new one. */
function findExisting(
  variables: readonly Variable[],
  name: string,
  environments: readonly string[],
) {
  const others = variables.filter(
    (each) =>
      each.name === name &&
      each.gitBranch === null &&
      each.environments.some((where) => environments.includes(where)),
  );
  const [first] = others;
  if (!first) return undefined;
  for (const each of others) checkMayChange(each);
  // Vercel keeps one value for several environments, so half of it can't change.
  if (others.length > 1 || !isSame(first.environments, environments)) {
    throw refuse(
      `${name} is there already for ${others.map(environmentsOf).join(", and another one for ")}. Set it for exactly the same environments, or delete it first.`,
    );
  }
  const { id } = first;
  if (!id) throw refuse(`Vercel doesn't say which one ${name} is.`);
  return { ...first, id };
}

const createdSchema = z.object({
  created: z
    .union([
      z.object({ id: z.string().nullish() }),
      z.array(z.object({ id: z.string().nullish() })),
    ])
    .optional(),
  /** Vercel says yes to the request, and here why it didn't do it. */
  failed: z
    .array(z.object({ error: z.object({ message: z.string() }) }))
    .default([]),
});

export interface NewVariable {
  name: string;
  value: string;
  environments: Environment[];
  sensitive?: boolean | undefined;
}

export async function planEnvVar(
  context: VercelContext,
  idOrName: string,
  { name, value, environments, sensitive }: NewVariable,
): Promise<Plan> {
  const { client } = context;
  const { project, label } = await openProject(context, idOrName);
  const { variables, hiddenCount, note } = await listEnvVars(
    context,
    project.id,
  );
  /** Then the new one belongs to Agent Tools too. */
  const isLimited = note !== undefined;
  const limit = isLimited ? { limit: ONLY_OWN } : {};
  const existing = findExisting(variables, name, environments);
  const isForDevelopment = environments.includes("development");
  const isSensitive = existing
    ? existing.type === "sensitive"
    : (sensitive ?? !isForDevelopment);
  if (existing && sensitive !== undefined && sensitive !== isSensitive) {
    throw refuse(
      `${name} is there already, and ${isSensitive ? "is" : "isn't"} sensitive. Leave that out to give it a new value, or delete it first.`,
    );
  }
  if (isSensitive && isForDevelopment) {
    throw refuse(
      "Vercel has no sensitive variables for development. Set that one by itself, without sensitive.",
    );
  }
  const where = environments.join(", ");
  const path = projectPath("v10", project.id, "/env");
  const answer = (id: string | null) => ({
    ...{ project: project.name, id, name, environments },
    isSensitive,
  });

  if (existing) {
    const { id } = existing;
    return {
      description: lines(
        `This gives the environment variable ${name} of ${label} a new value, for ${environmentsOf(existing)}. It was ${since(existing)}, and that value is gone after this.`,
        ORIGINS[existing.madeBy],
        NEXT_DEPLOYMENT,
      ),
      async apply() {
        await client.change({
          method: "PATCH",
          path: projectPath("v9", project.id, `/env/${pathPart(id)}`),
          body: { value },
          ...{ needs: NEEDS, ...limit },
        });
        return answer(id);
      },
    };
  }

  return {
    description: lines(
      `This adds the environment variable ${name} to ${label}, for ${where}.`,
      isSensitive
        ? "It's a sensitive one: nobody can read its value on Vercel afterwards."
        : "Whoever may see the project's variables on Vercel can read its value.",
      (isLimited || hiddenCount > 0) &&
        "Vercel may not show Agent Tools every variable, so it may be there already. Vercel then refuses.",
      isLimited &&
        "It will belong to Agent Tools. If you remove Agent Tools on Vercel, Vercel may delete it.",
      NEXT_DEPLOYMENT,
    ),
    async apply() {
      const { created, failed } = await client.change({
        method: "POST",
        path,
        body: {
          ...{ key: name, value, target: environments },
          type: isSensitive ? "sensitive" : "encrypted",
        },
        response: createdSchema,
        ...{ needs: NEEDS, ...limit },
      });
      const [failure] = failed;
      if (failure) throw refuse(`Vercel: ${failure.error.message}`);
      const [made] = [created ?? []].flat();
      return answer(made?.id ?? null);
    },
  };
}

export async function planEnvVarRemoval(
  context: VercelContext,
  idOrName: string,
  id: string,
): Promise<Plan> {
  const { client } = context;
  const { project, label } = await openProject(context, idOrName);
  const { variables } = await listEnvVars(context, project.id);
  const variable = variables.find((each) => each.id === id);
  if (!variable) {
    throw new ToolError(
      "not_found",
      `${label} has no environment variable with the ID ${id}, or Vercel doesn't show it to Agent Tools.`,
    );
  }
  checkMayChange(variable);
  const { name, environments } = variable;
  return {
    description: lines(
      `This deletes the environment variable ${name} of ${label}, for ${environmentsOf(variable)}. It was ${since(variable)}. Its value can't be brought back.`,
      ORIGINS[variable.madeBy],
      NEXT_DEPLOYMENT,
    ),
    async apply() {
      await client.change({
        method: "DELETE",
        path: projectPath("v9", project.id, `/env/${pathPart(id)}`),
        needs: NEEDS,
      });
      return { project: project.name, deleted: name, id, environments };
    },
  };
}
