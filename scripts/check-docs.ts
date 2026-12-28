import { statSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { COMMANDS } from "../apps/cli/help";
import { namesForLinks, sectionNamed } from "../apps/mcp/texts/link-names";

// The root map and the reader entry points identified in UPT-507.
export const readmeMaps = [
  "README.md",
  "apps/cli/README.md",
  "apps/mcp/README.md",
  "apps/mcp/app/README.md",
  "packages/api-tools/README.md",
  "packages/catalog/README.md",
  "packages/design-kit/README.md",
  "packages/internal/README.md",
  "packages/t3-code/api/README.md",
];

function anchorsIn(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const nameFor = namesForLinks();
  Bun.markdown.render(markdown, {
    heading: (words) => {
      anchors.add(nameFor(words.trim()).slice(sectionNamed("").length));
      return null;
    },
  });
  const html = Bun.markdown.html(markdown);
  for (const [, id] of html.matchAll(
    /<a\b[^>]*\s(?:id|name)=["']([^"']+)["']/gi,
  )) {
    if (id) anchors.add(id);
  }
  return anchors;
}

export async function checkDocs(root: string): Promise<string[]> {
  const errors: string[] = [];
  const manifest: { scripts: Record<string, string> } = await Bun.file(
    join(root, "package.json"),
  ).json();
  const cliCommands = new Set([
    "--help",
    "--version",
    ...COMMANDS.map(({ name }) => name),
  ]);
  const anchors = new Map<string, Set<string>>();

  for (const file of readmeMaps) {
    const doc = Bun.file(join(root, file));
    if (!(await doc.exists())) {
      errors.push(`${file}: required README is missing`);
      continue;
    }

    const destinations = new Set<string>();
    function checkCommand(example: string) {
      const script = /^bun run\s+([\w:-]+)/.exec(example)?.[1];
      if (script && !Object.hasOwn(manifest.scripts, script)) {
        errors.push(`${file}: unknown Bun script ${script}`);
      }
      const command = /^agent-tools\s+([\w-]+)/.exec(example)?.[1];
      if (command && !cliCommands.has(command)) {
        errors.push(`${file}: unknown Agent Tools command ${command}`);
      }
      return null;
    }

    Bun.markdown.render(await doc.text(), {
      link: (_, { href }) => {
        destinations.add(href);
        return null;
      },
      image: (_, { src }) => {
        destinations.add(src);
        return null;
      },
      codespan: checkCommand,
      code: (block, { language } = {}) => {
        if (language && /^(sh|bash|shell|zsh)$/.test(language)) {
          for (const line of block.split("\n")) checkCommand(line.trim());
        }
        return null;
      },
    });

    for (const destination of destinations) {
      // Only repository links. External URLs can change independently of CI.
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(destination)) continue;
      const [address = "", fragment = ""] = destination.split("#", 2);
      let path: string;
      let anchor: string;
      try {
        path = decodeURIComponent(address.split("?", 1)[0] ?? "");
        anchor = decodeURIComponent(fragment);
      } catch {
        errors.push(`${file}: invalid URL encoding in ${destination}`);
        continue;
      }
      const target = path.startsWith("/")
        ? resolve(root, `.${path}`)
        : resolve(root, path ? join(dirname(file), path) : file);
      const inside = relative(root, target);
      if (
        inside === ".." ||
        inside.startsWith(`..${sep}`) ||
        !statSync(target, { throwIfNoEntry: false })
      ) {
        errors.push(`${file}: missing repository path in ${destination}`);
        continue;
      }
      if (!anchor || extname(target).toLowerCase() !== ".md") continue;
      let known = anchors.get(target);
      if (!known) {
        known = anchorsIn(await Bun.file(target).text());
        anchors.set(target, known);
      }
      if (!known.has(anchor))
        errors.push(`${file}: missing heading or anchor in ${destination}`);
    }
  }
  return errors;
}

if (import.meta.main) {
  const errors = await checkDocs(resolve(import.meta.dir, ".."));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
}
