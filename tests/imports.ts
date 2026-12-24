import { dirname, join } from "node:path";
import {
  isCallExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isStringLiteralLikeNode,
  type Node,
  type SourceFile,
  SyntaxKind,
} from "typescript/ast";
import { API } from "typescript/async";

// What the code imports, for the tests that say what it may. TypeScript reads
// it, so it doesn't matter how an import is written.

const ROOT = join(import.meta.dir, "..");
/** Packages, what Next builds, and what the design kit keeps next to its code: what it's made from, and what it's built to. */
const NOT_OURS =
  /^(apps|packages)\/[^/]+\/(node_modules|\.next)\/|^packages\/design-kit\/(built|export)\/|\.d\.[cm]?ts$/;

/** Instead of a name, when the code puts the path together while it runs. Then nobody can say what it is. */
export const UNKNOWN = "a path that isn't a plain string";

export interface Import {
  readonly file: string;
  /** `db/agents`, `packages/github`, or a package from elsewhere as it's written. Starts with `..` when a path leaves the folder. */
  readonly to: string;
}

/** `db/agents` of `db/agents.ts`, and `packages/catalog` of its `index.ts`. An import can be written either way, and can have a `?query`. */
export const nameOf = (path: string) =>
  path
    .replace(/(?<=.)[?#].*$/s, "")
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\/index$/, "");

const textOf = (path: Node | undefined) =>
  path && isStringLiteralLikeNode(path) ? path.text : UNKNOWN;

/** The path that this part of the code imports, if it's an import: also one for types, `import()` and `require()`. */
function pathIn(node: Node, parent: Node | undefined): string | undefined {
  if (isImportDeclaration(node)) return textOf(node.moduleSpecifier);
  if (isExportDeclaration(node)) {
    return node.moduleSpecifier && textOf(node.moduleSpecifier);
  }
  if (isExternalModuleReference(node)) return textOf(node.expression);
  if (isImportTypeNode(node)) {
    const { argument } = node;
    return textOf(isLiteralTypeNode(argument) ? argument.literal : argument);
  }
  if (node.kind === SyntaxKind.ImportKeyword) return callOf(node, parent);
  if (isIdentifier(node) && /^(createR|r)equire$/.test(node.text)) {
    // By another name, it could import anything.
    return (node.text === "require" && callOf(node, parent)) || UNKNOWN;
  }
}

/** The path in `import(path)` or `require(path)`, for the part before the bracket. */
const callOf = (callee: Node, parent: Node | undefined) =>
  parent && isCallExpression(parent) && parent.expression === callee
    ? textOf(parent.arguments[0])
    : undefined;

function pathsIn(source: SourceFile): string[] {
  const paths: string[] = [];
  const visit = (node: Node, parent?: Node) => {
    const path = pathIn(node, parent);
    if (path !== undefined) paths.push(path);
    node.forEachChild((child) => void visit(child, node));
  };
  visit(source);
  return paths;
}

/** What these files import, by their paths. */
export async function importsOf(
  code: Readonly<Record<string, string>>,
): Promise<Import[]> {
  const api = new API();
  try {
    const found = Object.entries(code).map(async ([file, text]) => {
      const { sourceFile } = await api.createSourceFile(`/${file}`, text);
      return pathsIn(sourceFile).map((path) => {
        if (path === UNKNOWN) return { file, to: UNKNOWN };
        const to = path.startsWith(".")
          ? join(dirname(file), path)
          : path.replace(/^@agent-tools\//, "packages/");
        return { file, to: nameOf(to) };
      });
    });
    return (await Promise.all(found)).flat();
  } finally {
    await api.close();
  }
}

/** The names of the files with code in a folder. */
export const filesIn = (folder: string, root = ROOT) =>
  [
    ...new Bun.Glob("**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}").scanSync({
      cwd: join(root, folder),
      dot: true,
    }),
  ].filter((file) => !NOT_OURS.test(`${folder}/${file}`));

/** Everything that's written in a folder, by the path in it. */
export async function codeIn(folder: string): Promise<Record<string, string>> {
  const read = filesIn(folder).map(async (file) => [
    file,
    await Bun.file(join(ROOT, folder, file)).text(),
  ]);
  return Object.fromEntries(await Promise.all(read));
}
