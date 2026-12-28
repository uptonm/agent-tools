import { expect, test } from "bun:test";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDocs, readmeMaps } from "../scripts/check-docs";

test("README check catches a renamed entry point and a missing scoped map", async () => {
  const root = await mkdtemp(join(tmpdir(), "agent-tools-docs-"));
  try {
    const write = (file: string, content: string) =>
      Bun.write(join(root, file), content);
    for (const file of readmeMaps) await write(file, "# Map\n");
    await write(
      "package.json",
      JSON.stringify({ scripts: { local: "bun local.ts" } }),
    );
    await write("apps/cli/[entry].ts", "");
    await write("docs/map.md", '## Tool setup\n\n<a id="old-setup"></a>\n');
    await write(
      "apps/mcp/README.md",
      [
        "[Entry](../cli/%5Bentry%5D.ts)",
        "[Setup][setup]",
        "[Old setup](../../docs/map.md#old-setup)",
        "[External](https://example.com/guide)",
        "",
        "[setup]: ../../docs/map.md#tool-setup",
        "",
        "`agent-tools who`",
        "",
        "```sh",
        "bun run local",
        "```",
      ].join("\n"),
    );
    expect(await checkDocs(root)).toEqual([]);

    await rename(
      join(root, "apps/cli/[entry].ts"),
      join(root, "apps/cli/entry.ts"),
    );
    await rm(join(root, "apps/mcp/app/README.md"));
    await write("docs/map.md", '## New setup\n\n<a id="old-setup"></a>\n');
    await write("package.json", JSON.stringify({ scripts: {} }));
    expect(await checkDocs(root)).toEqual([
      "apps/mcp/README.md: unknown Bun script local",
      "apps/mcp/README.md: missing repository path in ../cli/%5Bentry%5D.ts",
      "apps/mcp/README.md: missing heading or anchor in ../../docs/map.md#tool-setup",
      "apps/mcp/app/README.md: required README is missing",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
