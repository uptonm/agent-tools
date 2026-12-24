import { z } from "zod";
import { ENVIRONMENTS } from "../operations/env-vars";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const projectRef = text().describe(
  "The project's name or id (prj_...).",
);

export const deploymentRef = text().describe(
  "The deployment's id (dpl_...) or its address.",
);

export const limit = (byDefault: number, max = 100) =>
  z
    .int()
    .min(1)
    .max(max)
    .default(byDefault)
    .describe("How many to return at most.");

/** For adding one. Vercel wants its name without a scheme or a path. */
export const domain = text()
  .toLowerCase()
  .regex(
    /^(\*\.)?([a-z0-9-]+\.)+[a-z0-9-]+$/,
    "Must be a domain, such as www.example.com.",
  );

/** One text, because inputs are flat. */
export const environments = text()
  .transform((value) => [
    ...new Set(value.split(",").map((each) => each.trim())),
  ])
  .pipe(z.array(z.enum(ENVIRONMENTS)).min(1))
  .describe(
    "Where it counts: production, preview or development. Several with commas between them.",
  );

/** On one line, so that it can't pass for more of what the owner is shown. */
export const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\p{Cc}\u2028\u2029]*$/u, "Must be on one line.");

const setting = () => oneLine(256).optional();

/** How a project is built. */
export const buildSettings = {
  framework: setting().describe(
    "Vercel's name for the framework, such as nextjs, vite or astro.",
  ),
  buildCommand: setting().describe("The command that builds it."),
  installCommand: setting().describe("The command that installs packages."),
  outputDirectory: setting().describe("The folder that the build ends up in."),
  rootDirectory: setting().describe(
    "The folder in the repo that the project is in.",
  ),
};

export const projectName = text().regex(
  /^[a-z0-9._-]{1,100}$/,
  "Must have only lowercase letters, digits, dots, dashes and underscores.",
);

/** For updates. */
export const hasChanges = ({
  project: _,
  ...changes
}: Record<string, unknown>): boolean =>
  Object.values(changes).some((value) => value !== undefined);
