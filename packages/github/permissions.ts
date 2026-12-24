/** Everything the tools need, by GitHub's name for it, with its name on GitHub's settings page. */
const LABELS = {
  metadata: "Metadata",
  contents: "Contents",
  pull_requests: "Pull requests",
  issues: "Issues",
  actions: "Actions",
  checks: "Checks",
  statuses: "Commit statuses",
} as const;

const labelOf = (name: string) =>
  Object.entries(LABELS).find(([key]) => key === name)?.[1] ?? name;

/** What a new App asks for. */
export const PERMISSIONS = Object.fromEntries(
  Object.keys(LABELS).map((name) => [name, "read"]),
);

/** `granted` is GitHub's own list, such as `{ contents: "read" }`. */
export function missingPermissions(granted: Record<string, string>): string[] {
  return Object.keys(LABELS)
    .filter((name) => !granted[name])
    .map((name) => `${labelOf(name)} (read)`);
}

/** `contents=read; pull_requests=read` becomes "Contents (read) or Pull requests (read)". */
export function describeNeeded(accepted: string): string {
  return accepted
    .replace(/(\w+)=(\w+)/g, (_, name, level) => `${labelOf(name)} (${level})`)
    .replace(/\s*;\s*/g, " or ")
    .replace(/\s*,\s*/g, ", ");
}
