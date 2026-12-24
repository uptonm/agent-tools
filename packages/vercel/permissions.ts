/** Everything the tools need to read, by Vercel's name for it, with its name on Vercel's pages. */
const LABELS = {
  deployment: "Deployment",
  project: "Project",
  domain: "Domain",
  team: "Team",
};

/** `granted` is Vercel's own list, such as "read:project read-write:domain". */
export function missingPermissions(granted: string): string[] {
  const names = granted.split(/[\s,]+/);
  return Object.entries(LABELS)
    .filter(
      ([name]) =>
        !names.includes(`read:${name}`) &&
        !names.includes(`read-write:${name}`),
    )
    .map(([, label]) => label);
}
