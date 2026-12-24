import { pathPart, ToolError } from "@agent-tools/internal";

export interface Repo {
  readonly owner: string;
  readonly name: string;
}

export interface ItemRef {
  readonly repo: Repo;
  readonly number: number;
}

const REPO = /^([\w-]+)\/([\w.-]+)$/;
const ITEM_URL =
  /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/(pull|issues)\/(\d+)(?:[/?#]\S*)?$/;

export const nameOf = ({ owner, name }: Repo) => `${owner}/${name}`;
export const pathOf = (repo: Repo) => `/repos/${nameOf(repo)}`;

/** The slashes in a file's path are part of the address here. Without a path, it's the top of the repo. */
export const contentsPath = (repo: Repo, path?: string) =>
  [`${pathOf(repo)}/contents`, ...(path?.split("/").map(pathPart) ?? [])].join(
    "/",
  );

export function parseRepo(value: string): Repo {
  const [, owner, name] = value.trim().match(REPO) ?? [];
  // A name of only dots would climb out of the path it goes into.
  if (!owner || !name || /^\.+$/.test(name)) {
    throw new ToolError(
      "invalid_input",
      "The repo must look like owner/name, such as uptonm/home.",
    );
  }
  return { owner, name };
}

/** Reads 42, #42 or a full URL. A URL already names its repo, so `repo` is only used without one. */
export function parseItemRef(
  ref: string,
  kind: "pull" | "issues",
  repo: () => Repo,
): ItemRef {
  const value = ref.trim();
  const [, owner, name, urlKind, urlNumber] = value.match(ITEM_URL) ?? [];
  if (owner && name && urlKind === kind) {
    return {
      repo: parseRepo(`${owner}/${name}`),
      number: Number(urlNumber),
    };
  }
  const number = Number(value.match(/^#?(\d{1,9})$/)?.[1]);
  if (!number) {
    const noun = kind === "pull" ? "pull request" : "issue";
    throw new ToolError(
      "invalid_input",
      `Expected the number or github.com URL of ${noun === "issue" ? "an" : "a"} ${noun}.`,
    );
  }
  return { repo: repo(), number };
}

/** The same for either kind, because GitHub gives both numbers from one row. */
export const parseAnyRef = (ref: string, repo: () => Repo): ItemRef =>
  parseItemRef(ref, ref.includes("/issues/") ? "issues" : "pull", repo);

/** Git's own rules, and nothing that starts with a dash. */
export const isBranchName = (name: string): boolean =>
  /^\w[\w./+@-]*$/.test(name) &&
  !/\.\.|\/\/|@\{|\/\.|(\.lock|[./])$/.test(name);
