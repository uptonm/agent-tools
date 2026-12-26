import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import { servedConnectors } from "@agent-tools/catalog/serve";
import { codeIdOf } from "../apps/cli/serve/print-code-id";

const T3_USAGE_FILES = [
  "packages/t3-code/serve.ts",
  "packages/t3-code/tools/usage-limits.ts",
  "packages/t3-code/operations/read-usage-limits.ts",
  "packages/t3-code/usage-address.ts",
  "packages/t3-code/usage-client.ts",
  "packages/t3-code/usage-history.ts",
];

/** The files that code in the CLI comes from. One with only types has none. */
async function filesInCli(): Promise<string[]> {
  const { metafile } = await Bun.build({
    entrypoints: ["apps/cli/index.ts"],
    target: "bun",
    metafile: true,
  });
  if (!metafile) throw new Error("The build didn't list its files.");
  return Object.values(metafile.outputs)
    .flatMap(({ inputs }) => Object.entries(inputs))
    .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
    .map(([path]) => path);
}

/** What only the site shows or decides. A change there must not make a new release. */
const SITE_ONLY = [
  "apps/mcp/",
  "packages/design-kit/",
  "packages/api-tools/",
  ...connectors.map(({ service }) => `packages/${service}/api/`),
  "packages/catalog/index.ts",
  "packages/catalog/home-box.ts",
  "packages/catalog/home-box.generated.ts",
  "packages/catalog/hosted.generated.ts",
  "packages/internal/access.ts",
  "packages/internal/home-api-sender.ts",
  ...connectors.flatMap(({ service, runsOn }) =>
    runsOn === "hosted"
      ? [`packages/${service}/`]
      : [`packages/${service}/index.ts`, `packages/${service}/connection.ts`],
  ),
];

test("the CLI has none of the files that only the site needs", async () => {
  const files = await filesInCli();
  // Or the names here would be wrong, and the next line would always pass.
  expect(files).toContain("packages/assistant/serve.ts");
  expect(
    files.filter((file) => file.startsWith("packages/t3-code/")).sort(),
  ).toEqual(T3_USAGE_FILES.toSorted());
  expect(
    files.filter(
      (file) =>
        !T3_USAGE_FILES.includes(file) &&
        SITE_ONLY.some((start) => file.startsWith(start)),
    ),
  ).toEqual([]);
});

test("the machine at home runs just what the site has for it", () => {
  const local = servedConnectors.filter(({ service }) =>
    homeBoxConnectors.some((connector) => connector.service === service),
  );
  expect(local.map(({ service }) => service)).toEqual(
    homeBoxConnectors.map(({ service }) => service),
  );
  for (const [index, site] of homeBoxConnectors.entries()) {
    const served = local[index];
    expect(site.tools).toBe(served?.tools ?? []);
    expect(site.status).toBe(served?.status as typeof site.status);
    expect(site.find).toBe(served?.find);
    // Its steps run at home, so without them there would be no way to sign in.
    const { connection } = site;
    if (!connection) continue;
    expect(connection).toMatchObject({ ...served?.signIn });
    expect(served?.signIn).toBeDefined();
  }
  const hosted = servedConnectors.filter(
    (connector) => !local.includes(connector),
  );
  expect(hosted.map(({ service, tools }) => ({ service, tools }))).toEqual(
    connectors
      .filter(({ runsOn }) => runsOn === "hosted")
      .map(({ service, tools }) => ({
        service,
        tools: tools.filter(
          ({ readsOnHomeConnection }) => readsOnHomeConnection,
        ),
      }))
      .filter(({ tools }) => tools.length > 0),
  );
});

test("the name of serve's code changes with what it does, and not with a comment or a type", async () => {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-code-"));
  const idOf = async (used: string) => {
    await Bun.write(join(folder, "used.ts"), used);
    await Bun.write(
      join(folder, "index.ts"),
      'import { limit } from "./used";\nconsole.log(limit);\n',
    );
    return codeIdOf(join(folder, "index.ts"));
  };
  try {
    const first = await idOf("export const limit = 1;");
    const same = `
      /** How many. */
      export interface Limit { readonly most: number }
      export const limit: Limit["most"] = 1; // One.
      export const onlyForTheSite = "a text";
    `;
    expect(await idOf(same)).toBe(first);
    expect(await idOf("export const limit = 2;")).not.toBe(first);
  } finally {
    await rm(folder, { recursive: true });
  }
});
