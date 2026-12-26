import { expect, test } from "bun:test";
import { MORE, SECTIONS, TABS } from "../apps/mcp/frame/modules";

const PAGES = `${import.meta.dir}/../apps/mcp/app/(modules)`;

test("every module has a page, and phones reach each of them once", async () => {
  const modules = SECTIONS.flatMap((section) => section.modules);
  for (const { path } of modules) {
    expect(await Bun.file(`${PAGES}${path}/page.tsx`).exists()).toBe(true);
  }
  expect(new Set([...TABS, ...MORE])).toEqual(new Set(modules));
  expect(TABS.length + MORE.length).toBe(modules.length);
});

test("Tasks comes first under Workspace, and a phone keeps Approvals, Tasks, Agents and Activity in reach", () => {
  const labels = (modules: readonly { label: string }[]) =>
    modules.map(({ label }) => label);
  expect(labels(TABS)).toEqual(["Approvals", "Tasks", "Agents", "Activity"]);
  expect(labels(MORE)).toEqual([
    ...["Usage", "Specs", "Connectors"],
    ...["Home Connection", "Machines"],
  ]);
  expect(labels(SECTIONS[0]?.modules ?? [])).toEqual([
    "Approvals",
    "Activity",
    "Usage",
  ]);
  const workspace = SECTIONS.find(({ title }) => title === "Workspace");
  expect(labels(workspace?.modules ?? [])).toEqual([
    ...["Tasks", "Specs", "Connectors", "Agents"],
  ]);
});
