import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

const PACKAGES = join(import.meta.dir, "../packages");
const IMPORT = /(?:from|import|import\()\s*["']([^"']+)["']/g;

/** What the files of each package import from other packages here. */
async function importsBetweenPackages(): Promise<string[]> {
  const found: string[] = [];
  const files = new Glob("*/**/*.ts").scan({ cwd: PACKAGES });
  for await (const file of files) {
    const [own = ""] = file.split("/");
    if (file.includes("node_modules/") || own === "catalog") continue;
    const source = await Bun.file(join(PACKAGES, file)).text();
    for (const [, path = ""] of source.matchAll(IMPORT)) {
      const other = path.startsWith(".")
        ? join(file, "..", path).split("/")[0]
        : path.match(/^@agent-tools\/([^/]+)/)?.[1];
      if (other && other !== own) found.push(`${file}: ${other}`);
    }
  }
  return found;
}

test("connectors import nothing from each other", async () => {
  const found = await importsBetweenPackages();
  expect(found.length).toBeGreaterThan(100);
  expect(found.filter((each) => !each.endsWith(": internal"))).toEqual([]);
  expect(found.filter((each) => each.startsWith("internal/"))).toEqual([]);
});

/** What a page may use of Clerk's. None of it says who may do something. */
const FROM_CLERK: Record<string, string[]> = {
  "@clerk/nextjs": ["ClerkProvider", "useAuth", "useClerk", "useUser"],
  "@clerk/shared/keys": ["parsePublishableKey"],
};

test("only auth/clerk.ts asks Clerk for a session", async () => {
  const root = join(import.meta.dir, "..");
  const files = new Glob("{apps,packages}/**/*.{ts,tsx,mts,js,jsx,mjs}");
  const found: string[] = [];
  for await (const file of files.scan({ cwd: root })) {
    if (file.includes("node_modules/")) continue;
    if (file === "apps/mcp/auth/clerk.ts") continue;
    const source = await Bun.file(join(root, file)).text();
    // Any other way to load it stays in the text, and is found below.
    const rest = source.replace(
      /^import \{([^}]*)\} from "(@clerk\/[^"]*)";$/gm,
      (whole, names: string, path: string) => {
        const used = names.split(",").map((name) => name.trim());
        const isFine = used.every(
          (name) => !name || FROM_CLERK[path]?.includes(name),
        );
        if (isFine) found.push(file);
        return isFine ? "" : whole;
      },
    );
    expect([file, rest.match(/.*@clerk\/.*/)?.[0]]).toEqual([file, undefined]);
  }
  expect(found).toContain("apps/mcp/app/layout.tsx");
});
