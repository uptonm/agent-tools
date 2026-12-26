import { SPEC_PUSHES } from "../../../../../scripts/pull-request/sample/specs";

export type Mark = "changed" | "new" | "deleted";

export interface Spec {
  path: string;
  repo: string;
  title: string;
  text: string;
  previous?: string;
  hoursAgo: number;
  mark?: Mark;
  author: string;
  gone?: boolean;
}

const files = new Map<string, Spec>();
for (const { repo, by, hoursAgo, files: push, isNews } of SPEC_PUSHES) {
  for (const [path, body] of Object.entries(push)) {
    const key = `${repo}/${path}`;
    const previous = files.get(key)?.text;
    const code =
      "backup verify --source basement --include photos,documents,settings --report-format summary --notify-on-error";
    const text = path.endsWith("/backups.md")
      ? `${body}\n## Check the latest copy\n\n\`\`\`sh\n${code}\n\`\`\`\n`
      : body;
    files.set(key, {
      path,
      repo,
      title: body.split("\n")[0]?.slice(2) ?? "Spec",
      text,
      previous,
      hoursAgo,
      mark: isNews ? (previous ? "changed" : "new") : undefined,
      author: by,
    });
  }
}

export const keyOf = ({ repo, path }: Spec) => `${repo}/${path}`;

const wifi = files.get("example/basement/docs/specs/network/guests.md");
if (wifi) {
  wifi.mark = "deleted";
  wifi.hoursAgo = 24;
}
const bread = files.get("example/recipes/docs/specs/weekend-bread.md");
if (bread) bread.gone = true;

export const specs = [...files.values()].sort(
  (a, b) => a.hoursAgo - b.hoursAgo,
);

export const ageOf = ({ hoursAgo }: Spec) =>
  hoursAgo < 24 ? `${hoursAgo}h ago` : `${Math.floor(hoursAgo / 24)}d ago`;
