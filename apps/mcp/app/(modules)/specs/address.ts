import { posix } from "node:path";
import { type FilePlace, SPECS } from "../../../db/repo-texts";
import type { LinkTo } from "../../../texts/addresses";

const FOLDER = `${SPECS.folder}/`;
const MARKDOWN = /\.md$/i;

/** Without a dot: `proxy.ts` leaves out an address with one, and then nobody is signed in there. */
const SIGNS: Record<string, string> = { "~": "~7E", ".": "~2E" };

const write = (part: string) =>
  encodeURIComponent(
    part.toWellFormed().replaceAll(/[~.]/g, (sign) => SIGNS[sign] ?? sign),
  );

const read = (part: string) =>
  decodeURIComponent(part).replaceAll(/~(7E|2E)/g, (_, code) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );

/** The page of a spec: `/specs/1234/backups` for `docs/specs/backups.md`. */
export function pathOfSpec({ repoId, path }: FilePlace, section = ""): string {
  const whole = path.slice(FOLDER.length);
  const short = whole.replace(/\.md$/, "");
  // Such as `notes.md.md`, which would be read as `notes.md`.
  const isClear = /[^/]$/.test(short) && !MARKDOWN.test(short);
  const parts = (isClear ? short : whole).split("/").map(write);
  const hash = section && `#${encodeURIComponent(section.toWellFormed())}`;
  return `/specs/${repoId}/${parts.join("/")}${hash}`;
}

/** What `pathOfSpec` made, as `repo-texts` calls it. Undefined for what it never makes. */
export function placeFrom(parts: readonly string[]): string | undefined {
  try {
    const [id = "", ...rest] = parts.map(read);
    const path = rest.join("/");
    return `${id}/${FOLDER}${path}${MARKDOWN.test(path) ? "" : ".md"}`;
  } catch {
    // Half of a sign, such as "%E0".
    return undefined;
  }
}

/** Links from one spec to others in the same repo, by their files. */
export function linksIn(from: FilePlace, specs: readonly FilePlace[]): LinkTo {
  const pages = new Map(
    specs
      .filter(({ repoId }) => repoId === from.repoId)
      .map((spec) => [spec.path, pathOfSpec(spec)]),
  );
  return (address) => {
    const start = address.startsWith("/")
      ? "/"
      : `/${posix.dirname(from.path)}`;
    return pages.get(posix.join(start, address).slice(1));
  };
}

const onGithub = (path: string) =>
  `https://github.com/${path.split("/").map(encodeURIComponent).join("/")}`;

/** The file on GitHub, or what became of it when it's deleted. */
export const githubPageOf = (
  repo: { readonly name: string; readonly branch: string },
  { path, blob }: { readonly path: string; readonly blob: string | null },
) =>
  onGithub(
    `${repo.name}/${blob === null ? "commits" : "blob"}/${repo.branch}/${path}`,
  );
