/** Everything the tools need, by GitHub's name for it, with its name on GitHub's settings page. */
const LABELS = {
  metadata: "Metadata",
  contents: "Contents",
  pull_requests: "Pull requests",
  issues: "Issues",
  actions: "Actions",
  workflows: "Workflows",
  checks: "Checks",
  statuses: "Commit statuses",
} as const;

/** Nothing that looks needs it. GitHub asks for it when a file that's written is a workflow. */
const ONLY_TO_CHANGE = ["workflows"];

/** All that the tools that only look need. */
export const TO_LOOK: Record<string, string> = Object.fromEntries(
  Object.keys(LABELS)
    .filter((name) => !ONLY_TO_CHANGE.includes(name))
    .map((name) => [name, "read"]),
);

/** The same for an App that wasn't given all of it. */
export const toLookWith = (granted: Record<string, string>) =>
  Object.fromEntries(Object.entries(TO_LOOK).filter(([name]) => granted[name]));

const otherLabels: Readonly<Record<string, string>> = {
  ...LABELS,
  deployments: "Deployments",
};

export const labelOf = (name: string) =>
  otherLabels[name] ??
  name.charAt(0).toUpperCase() + name.slice(1).replaceAll("_", " ");

/** `granted` is GitHub's own list, such as `{ contents: "read" }`. */
export function missingPermissions(granted: Record<string, string>): string[] {
  return Object.keys(TO_LOOK)
    .filter((name) => !granted[name])
    .map((name) => `${labelOf(name)} (read)`);
}

const LEVELS = ["read", "write", "admin"];

/** Whether the App has one of the choices in `accepted`, such as `issues=write; pull_requests=write`. */
export function isGranted(
  accepted: string,
  granted: Record<string, string>,
): boolean {
  return accepted.split(";").some((choice) =>
    choice.split(",").every((each) => {
      const [name = "", level = ""] = each.trim().split("=");
      return LEVELS.indexOf(granted[name] ?? "") >= LEVELS.indexOf(level);
    }),
  );
}

/** The ones that only the tools that change something need. Without them, the others work all the same. */
const TO_CHANGE = [
  "contents",
  "pull_requests",
  "issues",
  "actions",
  ...ONLY_TO_CHANGE,
];

export const missingToChange = (granted: Record<string, string>): string[] =>
  TO_CHANGE.filter((name) => !isGranted(`${name}=write`, granted)).map(labelOf);

/** `contents=read; pull_requests=read` becomes "Contents (read) or Pull requests (read)". */
export function describeNeeded(accepted: string): string {
  return accepted
    .replace(/(\w+)=(\w+)/g, (_, name, level) => `${labelOf(name)} (${level})`)
    .replace(/\s*;\s*/g, " or ")
    .replace(/\s*,\s*/g, ", ");
}
