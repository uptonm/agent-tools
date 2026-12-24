import { expect, test } from "bun:test";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { machineTools } from "@agent-tools/catalog/machine";
import { NOT_PORTED, PORTED } from "../scripts/parity-map";

const tools = [...catalog, ...machineTools];

test("docs/parity.md is up to date with the tools", async () => {
  const page = await Bun.file(
    join(import.meta.dir, "../docs/parity.md"),
  ).text();
  const lines = page.split("\n").map((line) => line.replace(/ +/g, " "));
  const ported = Object.entries(PORTED);
  expect(page).toContain(`\n${ported.length} of `);
  for (const [command, { tool }] of ported) {
    const effect = tools.find(({ name }) => name === tool)?.effect;
    const row = lines.find((line) => line.includes(`\`${command}\``));
    expect(row).toContain(`| \`${tool}\` | ${effect} |`);
  }
  for (const [command, why] of Object.entries(NOT_PORTED)) {
    const row = lines.find((line) => line.includes(`\`${command}\``));
    expect(row).toContain(`| Not ported | | ${why} |`);
  }
});
