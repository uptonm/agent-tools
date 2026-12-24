/** What the tools need, by Vercel's name for it, with its name on Vercel's pages. */
const LABELS = {
  deployment: "Deployments",
  project: "Projects",
  "project-env-vars": "Project Environment Variables",
  domain: "Domains",
  team: "Teams",
};

/**
 * With the usual permission, an integration only gets to the variables that it
 * made. This one is for everybody's, in all projects, values included. So
 * Agent Tools doesn't ask for it, and only notices when it's there.
 */
const EVERYBODYS = "global-project-env-vars";

export const mayChangeAllVariables = (granted: string): boolean =>
  granted.includes(`read-write:${EVERYBODYS}`);

/** The one that no tool changes. */
const ONLY_TO_LOOK = "team";

/** By the names on Vercel's pages. */
export interface Missing {
  readonly toLook: string[];
  /** Read is there, and Read and write isn't. */
  readonly toChange: string[];
}

export const NOTHING_MISSING: Missing = { toLook: [], toChange: [] };

/**
 * `granted` is Vercel's own list, such as "read:project read-write:domain".
 * Its docs only show "read:project", so this is a hint and never a reason to
 * stop. When none of the names is in it, it's written in some other way, and
 * says nothing.
 */
export function missingPermissions(granted: string): Missing {
  const names = granted.replace(EVERYBODYS, "project-env-vars").split(/[\s,]+/);
  const all = Object.entries(LABELS);
  const writes = (name: string) => names.includes(`read-write:${name}`);
  const reads = (name: string) =>
    names.includes(`read:${name}`) || writes(name);
  if (!all.some(([name]) => reads(name))) return NOTHING_MISSING;
  const labelsOf = (isMissing: (name: string) => boolean) =>
    all.filter(([name]) => isMissing(name)).map(([, label]) => label);
  return {
    toLook: labelsOf((name) => !reads(name)),
    toChange: labelsOf(
      (name) => name !== ONLY_TO_LOOK && reads(name) && !writes(name),
    ),
  };
}
