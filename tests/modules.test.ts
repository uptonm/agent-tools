import { expect, test } from "bun:test";
import { MODULES, SECTIONS } from "../apps/mcp/frame/modules";

const PAGES = `${import.meta.dir}/../apps/mcp/app/(modules)`;

test("every module has a page, and phones reach each of them once", async () => {
  const modules = SECTIONS.flatMap((section) => section.modules);
  for (const { path } of modules) {
    expect(await Bun.file(`${PAGES}${path}/page.tsx`).exists()).toBe(true);
  }
  expect(MODULES).toEqual(modules);
  expect(new Set(modules.map((m) => m.path)).size).toBe(modules.length);
});

test("Desktop and mobile use the same navigation groups", () => {
  const labels = (modules: readonly { label: string }[]) =>
    modules.map(({ label }) => label);
  expect(labels(SECTIONS[2]?.modules ?? [])).toEqual([
    "Home Connection",
    "Machines",
  ]);
  expect(labels(SECTIONS[0]?.modules ?? [])).toEqual([
    "Approvals",
    "Activity",
    "Usage",
  ]);
  const workspace = SECTIONS.find(({ title }) => title === "Workspace");
  expect(labels(workspace?.modules ?? [])).toEqual([
    ...["Tasks", "Specs", "Rules and skills", "Connectors", "Agents"],
  ]);
});
