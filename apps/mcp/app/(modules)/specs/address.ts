import { posix } from "node:path";
import type { FilePlace } from "../../../db/repo-texts";
import { pathOfSpec } from "../../../repo-texts/address";
import type { LinkTo } from "../../../texts/addresses";

/** Links from one spec to others in the same repo, by their files. */
export function linksIn(
  from: FilePlace,
  specs: readonly FilePlace[],
  address: (spec: FilePlace) => string = pathOfSpec,
): LinkTo {
  const pages = new Map(
    specs
      .filter(({ repoId }) => repoId === from.repoId)
      .map((spec) => [spec.path, address(spec)]),
  );
  return (address) => {
    const start = address.startsWith("/")
      ? "/"
      : `/${posix.dirname(from.path)}`;
    return pages.get(posix.join(start, address).slice(1));
  };
}

export const onGithub = (path: string) =>
  `https://github.com/${path.split("/").map(encodeURIComponent).join("/")}`;

/** The file on GitHub, or what became of it when it's deleted. */
export const githubPageOf = (
  repo: { readonly name: string; readonly branch: string },
  { path, blob }: { readonly path: string; readonly blob: string | null },
) =>
  onGithub(
    `${repo.name}/${blob === null ? "commits" : "blob"}/${repo.branch}/${path}`,
  );

/** The owner's review for a change already on GitHub. */
export const reviewOfSpec = (spec: FilePlace) => `${pathOfSpec(spec)}?review=1`;
