/** Everything the tools need to read, by Vercel's name for it, with its name on Vercel's pages. */
const LABELS = {
  deployment: "Deployment",
  project: "Project",
  domain: "Domain",
  team: "Team",
};

/**
 * `granted` is Vercel's own list, such as "read:project read-write:domain".
 * Its docs only show "read:project", so this is a hint and never a reason to
 * stop. When none of the names is in it, it's written in some other way, and
 * says nothing.
 */
export function missingPermissions(granted: string): string[] {
  const names = granted.split(/[\s,]+/);
  const all = Object.entries(LABELS);
  const missing = all
    .filter(
      ([name]) =>
        !names.includes(`read:${name}`) &&
        !names.includes(`read-write:${name}`),
    )
    .map(([, label]) => label);
  return missing.length === all.length ? [] : missing;
}
