import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { REPO } from "./repo";

/**
 * Which spec and which issues a pull request belongs to. Without any
 * dependencies, because the check runs before they're installed.
 */
const FILES = "https://github.com/uptonm/agent-tools/blob";
const ISSUES = "https://linear.app/uptonm/issue";

/** Where the rules for work on the repo itself are, which has no spec. */
const GUIDE = "CONTRIBUTING.md";
const isSpec = (path: string) =>
  path === GUIDE || /^docs\/specs\/[\w-]+\.md$/.test(path);

export interface Section {
  /** From the root of the repo. */
  path: string;
  /** As GitHub writes it after the #. */
  anchor: string;
  title: string;
}

/** GitHub's way to make an address of a heading. */
export const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\p{M}\p{Pc}\- ]/gu, "")
    .replaceAll(" ", "-");

function sectionsIn(path: string): Section[] {
  const text = readFileSync(join(REPO, path), "utf8");
  return [...text.matchAll(/^#{1,6} (.+)$/gm)].map(([, heading = ""]) => {
    const title = heading.replaceAll(/[*`]|\[([^\]]*)\]\([^)]*\)/g, "$1");
    return { path, anchor: anchorOf(title), title };
  });
}

/** Finds `docs/specs/agent-identities.md#presets`. Throws when it isn't there, and says what is. */
export function findSection(place: string): Section {
  const [file = "", anchor] = place.split("#");
  const path = normalize(file);
  if (!isSpec(path) || !existsSync(join(REPO, path))) {
    throw new Error(
      `${path} isn't a spec. Take a file in docs/specs, or ${GUIDE} for work on the repo itself.`,
    );
  }
  const sections = sectionsIn(path);
  const found = sections.find((each) => each.anchor === anchor);
  if (found) return found;
  const all = sections.map((each) => `  ${path}#${each.anchor}`).join("\n");
  throw new Error(`${path} has no section "${anchor ?? ""}". It has:\n${all}`);
}

/** The places that a text links to, as `findSection` takes them. */
export const placesIn = (text: string): string[] =>
  Array.from(
    text.matchAll(
      /https:\/\/github\.com\/uptonm\/agent-tools\/blob\/[^/\s]+\/([^\s)#]+#[^\s)]+)/g,
    ),
    ([, place = ""]) => decodeURIComponent(place),
  );

/** The issues that a text links to, each one once. */
export const issuesIn = (text: string): string[] => [
  ...new Set(
    Array.from(
      text.matchAll(/https:\/\/linear\.app\/uptonm\/issue\/(UPT-\d+)\b/g),
      ([, issue = ""]) => issue,
    ),
  ),
];

export interface Issue {
  id: string;
  title: string;
}

/** At this commit, so that the link still leads there after the spec has changed. */
const linkTo = ({ path, anchor }: Section, commit: string) =>
  `${FILES}/${commit}/${path}#${anchor}`;

export function writeLinks(
  sections: Section[],
  issues: Issue[],
  commit: string,
): string {
  const specs = [...new Set(sections.map(({ path }) => path))].map((path) => {
    const links = sections
      .filter((section) => section.path === path)
      .map((section) => `[${section.title}](${linkTo(section, commit)})`);
    return `- **${path === GUIDE ? "Guide" : "Spec"}:** ${links.join(", ")} in \`${path}\``;
  });
  const work = issues.map(
    ({ id, title }) => `- **Issue:** [${id}](${ISSUES}/${id}) ${title}`,
  );
  return [...specs, ...work].join("\n");
}
