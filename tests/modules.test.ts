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
  expect(labels(MORE)).toEqual(["Connectors", "Home Connection", "Machines"]);
  const workspace = SECTIONS.find(({ title }) => title === "Workspace");
  expect(labels(workspace?.modules ?? [])).toEqual([
    "Tasks",
    "Connectors",
    "Agents",
  ]);
  // Each number in the navigation says what it counts.
  const counted = SECTIONS.flatMap(({ modules }) => modules).flatMap(
    ({ label, counts }) => (counts ? [[label, counts]] : []),
  );
  expect(counted).toEqual([
    ["Approvals", "waiting"],
    ["Tasks", "can't move"],
  ]);
});
