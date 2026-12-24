import { dirname, join } from "node:path";

// What the code imports, for the tests that say what it may.

const ROOT = join(import.meta.dir, "..");
/** The design kit keeps what it's made from, and what it's built to, next to its code. */
const NOT_OURS =
  /(^|\/)(node_modules|\.next|design-kit\/(built|export))\/|\.d\.ts$/;
/** `import`, `export … from`, `import()` and `require()`, in any quotes. */
const IMPORTS = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*(["'`])([^"'`]+)\1/g;

export interface Import {
  readonly file: string;
  /** `db/agents`, `packages/github`, or a package from elsewhere as it's written. Starts with `..` when a path leaves the folder. */
  readonly to: string;
}

/** `db/agents` of `db/agents.ts`, and `packages/catalog` of its `index.ts`. An import can be written either way. */
export const nameOf = (path: string) =>
  path.replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, "");

export function importsOf(file: string, text: string): Import[] {
  return [...text.matchAll(IMPORTS)].map(([, , name = ""]) => {
    const to = name.startsWith(".")
      ? join(dirname(file), name)
      : name.replace(/^@agent-tools\//, "packages/");
    return { file, to: nameOf(to) };
  });
}

export const readFrom = (folder: string, file: string) =>
  Bun.file(join(ROOT, folder, file)).text();

export const filesIn = (folder: string) =>
  [
    ...new Bun.Glob("**/*.{ts,tsx,js,jsx,mjs,cjs}").scanSync({
      cwd: join(ROOT, folder),
      dot: true,
    }),
  ].filter((file) => !NOT_OURS.test(`${folder}/${file}`));

export async function importsIn(folder: string): Promise<Import[]> {
  const found: Import[] = [];
  for (const file of filesIn(folder)) {
    found.push(...importsOf(file, await readFrom(folder, file)));
  }
  return found;
}
