import type { Folder } from "../../../db/repo-texts";
import { isOverdue } from "../../../repo-texts/freshness";
import type { Listed } from "../../../repo-texts/read";
import { paragraphsOf, wordsOf } from "../../../texts/paragraphs";
import { sectionsOf } from "../../../texts/sections";

export function sourceIsOverdue(repo: Folder, now: number) {
  return (
    repo.problem !== null ||
    repo.skippedAt !== null ||
    isOverdue(repo.readAt, now)
  );
}

/** The first prose paragraph describes the spec. Use the Markdown parser for plain text. */
export function describeSpec(text: string) {
  const paragraphs = paragraphsOf(text);
  const first = paragraphs.find(
    ({ part }) => part?.token.type === "paragraph_open",
  );
  const purpose = first?.part ? wordsOf(first.part).replace(/\s+/g, " ") : "";
  const sections = sectionsOf(text, paragraphs).filter(
    ({ level }) => level > 1,
  );
  const limit = 180;
  return {
    purpose:
      purpose.length > limit
        ? `${purpose.slice(0, limit).replace(/\s+\S*$/, "")}…`
        : purpose,
    sections: sections.length,
  };
}

const AREAS = [
  {
    title: "Tasks & queue",
    icon: "checklist",
    files: ["tasks", "queue", "starting-work"],
  },
  {
    title: "Access & approvals",
    icon: "lock",
    files: ["agent-identities", "approvals", "cli-identities"],
  },
  {
    title: "Connectors",
    icon: "grid",
    files: ["connectors", "github", "clerk", "all-api-tools"],
  },
  {
    title: "Home & machines",
    icon: "home",
    files: ["home-connection", "machines", "local-tools"],
  },
  {
    title: "Notifications & messages",
    icon: "bell",
    files: ["notifications", "messages", "events"],
  },
  {
    title: "Specs & memory",
    icon: "file",
    files: ["specs-and-artifacts", "memory", "rules-and-skills"],
  },
];

/** Use the product's index areas for its own specs, and group other specs by repository. */
export function groupsOf(specs: readonly Listed[]) {
  return [...Map.groupBy(specs, ({ repo }) => repo.name)]
    .sort(([one], [other]) => one.localeCompare(other, "en"))
    .flatMap(([repo, files]) => {
      const titleOrder = (a: Listed, b: Listed) =>
        a.title.localeCompare(b.title, "en");
      if (repo !== "uptonm/agent-tools") {
        return [
          { title: repo, icon: "branch", files: files.toSorted(titleOrder) },
        ];
      }
      const byName = new Map(files.map((file) => [file.path, file]));
      const areas = AREAS.map(({ title, icon, files }) => ({
        title,
        icon,
        files: files.flatMap((name) => {
          const path = `docs/specs/${name}.md`;
          const file = byName.get(path);
          byName.delete(path);
          return file ? [file] : [];
        }),
      }));
      return [
        ...areas,
        {
          title: "Other specs",
          icon: "file",
          files: [...byName.values()].toSorted(titleOrder),
        },
      ];
    })
    .filter(({ files }) => files.length > 0);
}
