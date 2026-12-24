import {
  lines,
  type Plan,
  pathPart,
  refuse,
  ToolError,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { VercelContext } from "../../connect";
import { projectSchema, summarizeProject } from "../project";
import { listed } from "./describe";
import { openedSchema, openProject, projectPath } from "./open-project";

/** What people call each of them. */
const SETTINGS = {
  name: "name",
  framework: "framework",
  buildCommand: "build command",
  installCommand: "install command",
  outputDirectory: "output folder",
  rootDirectory: "root folder",
  nodeVersion: "Node.js version",
} as const;
type Setting = keyof typeof SETTINGS;

/** An empty one is Vercel's own choice. */
export type Settings = { [Key in Setting]?: string | undefined };

const settingsIn = (values: Settings) =>
  (Object.keys(SETTINGS) as Setting[]).flatMap((key) => {
    const value = values[key];
    return value === undefined
      ? []
      : [{ key, label: SETTINGS[key], value: value || null }];
  });

const asBody = (values: Settings) =>
  Object.fromEntries(settingsIn(values).map(({ key, value }) => [key, value]));

const shown = (value: string | null) =>
  value === null ? "Vercel's own choice" : `"${value}"`;

const NEEDS = "Projects";

async function isThere({ client }: VercelContext, name: string) {
  try {
    await client.get(`/v9/projects/${pathPart(name)}`, {}, projectSchema);
    return true;
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return false;
    throw error;
  }
}

export async function planProject(
  context: VercelContext,
  { repo, ...settings }: Settings & { name: string; repo?: string | undefined },
): Promise<Plan> {
  const { name, ...others } = settings;
  if (await isThere(context, name)) {
    throw refuse(`There is a project ${name} already.`);
  }
  return {
    description: lines(
      `This adds the project ${name} to the team on Vercel.`,
      ...settingsIn(others).map(
        ({ label, value }) => `- ${label}: ${shown(value)}`,
      ),
      repo
        ? `It's connected to ${repo} on GitHub. From then on, Vercel builds every push there, and what's on the production branch goes live.`
        : "It's empty, and connected to no repo.",
    ),
    async apply() {
      const created = await context.client.change({
        method: "POST",
        path: "/v11/projects",
        body: {
          ...asBody(settings),
          ...(repo && { gitRepository: { type: "github", repo } }),
        },
        response: projectSchema,
        needs: NEEDS,
      });
      return summarizeProject(created);
    },
  };
}

const showSettings = (project: z.output<typeof openedSchema>) =>
  Object.fromEntries(
    (Object.keys(SETTINGS) as Setting[]).map((key) => [key, project[key]]),
  );

export async function planProjectUpdate(
  context: VercelContext,
  idOrName: string,
  settings: Settings,
): Promise<Plan> {
  const { project, label, live } = await openProject(context, idOrName);
  const changes = settingsIn(settings).filter(
    ({ key, value }) => value !== project[key],
  );
  if (changes.length === 0) {
    throw refuse(`${label} is already like that. Nothing was changed.`);
  }
  return {
    description: lines(
      `This changes ${label}:`,
      ...changes.map(
        ({ key, label, value }) =>
          `- ${label} from ${shown(project[key])} to ${shown(value)}`,
      ),
      "New builds use it. What's live stays as it is until then.",
      live,
    ),
    async apply() {
      const updated = await context.client.change({
        method: "PATCH",
        path: projectPath("v9", project.id),
        body: Object.fromEntries(changes.map(({ key, value }) => [key, value])),
        response: openedSchema,
        needs: NEEDS,
      });
      return {
        id: project.id,
        before: showSettings(project),
        after: showSettings(updated),
      };
    },
  };
}

export async function planPause(
  context: VercelContext,
  idOrName: string,
): Promise<Plan> {
  const { project, label, addresses, live } = await openProject(
    context,
    idOrName,
  );
  if (project.paused) throw refuse(`${label} is paused already.`);
  return {
    description: lines(
      `This takes ${label} offline. Nobody can open ${addresses} until it's unpaused, and new builds don't go live by themselves.`,
      live,
    ),
    async apply() {
      await context.client.change({
        method: "POST",
        path: projectPath("v1", project.id, "/pause"),
        needs: NEEDS,
      });
      return { project: project.name, isPaused: true };
    },
  };
}

export async function planUnpause(
  context: VercelContext,
  idOrName: string,
): Promise<Plan> {
  const { project, label, addresses, live } = await openProject(
    context,
    idOrName,
  );
  if (project.paused === false) throw refuse(`${label} isn't paused.`);
  return {
    description: lines(
      `This takes ${label} back online, at ${addresses}. New builds for production go live by themselves again.`,
      live,
    ),
    async apply() {
      await context.client.change({
        method: "POST",
        path: projectPath("v1", project.id, "/unpause"),
        needs: NEEDS,
      });
      return { project: project.name, isPaused: false };
    },
  };
}

export async function planProjectRemoval(
  context: VercelContext,
  idOrName: string,
): Promise<Plan> {
  const { project, domains, label, live } = await openProject(
    context,
    idOrName,
  );
  const { repo } = summarizeProject(project);
  return {
    description: lines(
      `This deletes ${label}, with all its deployments, settings and environment variables. It can't be undone.`,
      domains.length > 0 &&
        `These addresses stop working: ${listed(domains.map(({ name }) => name))}.`,
      repo ? `The code in ${repo} stays.` : "It isn't connected to a repo.",
      live,
    ),
    async apply() {
      await context.client.change({
        method: "DELETE",
        path: projectPath("v9", project.id),
        needs: NEEDS,
      });
      return { deleted: project.name, id: project.id };
    },
  };
}
