import { type FilePlace, SPECS } from "../db/repo-texts";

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
