import { expect, test } from "bun:test";
import type { LoadedApi } from "../apps/mcp/access/api-catalog";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import {
  groupsFor,
  toolsFor,
} from "../apps/mcp/app/(modules)/agents/api-tools/model";
import {
  ASK_MOST,
  NO_ALLOW,
} from "../apps/mcp/app/(modules)/agents/permission-words";

const call = (
  index: number,
  group: string,
  extra: { since?: number; effect?: "read" | "write" } = {},
) =>
  ({
    name: `spotify_api_tool_${index}`,
    title: `Tool ${index}`,
    group,
    since: extra.since ?? 1,
    effect: extra.effect ?? "read",
    method: extra.effect === "write" ? "POST" : "GET",
    path: `/x/${index}`,
    description: "",
    careful: extra.effect === "write" ? "Not checked by hand" : false,
    inputs: [],
    leavesOut: [],
    needs: [],
    showsNow: false,
    old: false,
  }) as const;

const groups = Array.from({ length: 36 }, (_, index) => ({
  name: `spotify/g${index}`,
  label: `Group ${index}`,
  ...(index === 0 && { mostIs: "ask" as const }),
}));

const loaded = {
  api: {
    update: 2,
    calls: [
      ...Array.from({ length: 200 }, (_, index) =>
        call(index, "spotify/g0", {
          since: index < 3 ? 2 : 1,
          effect: index % 2 === 0 ? "read" : "write",
        }),
      ),
      ...groups.slice(1).map((group, index) => call(200 + index, group.name)),
    ],
    config: { groups },
    scopes: [],
  },
  tools: [],
  byName: new Map(),
  toolbox: { service: "spotify", label: "Spotify", apiTools: [] },
} as unknown as LoadedApi;

test("the API tools page never shows more than 60 rows", () => {
  const overview = toolsFor(loaded, NOTHING, {});
  expect(overview.groups.length).toBeLessThanOrEqual(60);
  expect(overview.groups.length).toBe(36);
  const group = toolsFor(loaded, NOTHING, { group: "spotify/g0" });
  expect(group.tools.length).toBe(50);
  expect(group.pages).toBe(4);
  const search = toolsFor(loaded, NOTHING, { q: "Tool 1" });
  expect(search.tools.length).toBeLessThanOrEqual(30);
});

test("new calls in a group that is on stay off until the owner turns them on", () => {
  const permissions = change(NOTHING, {
    group: "spotify/g0",
    setting: { reads: "allow", writes: "off", upTo: 1 },
  });
  const [group] = groupsFor(loaded, permissions);
  expect(group?.pending.map(({ name }) => name)).toEqual([
    "spotify_api_tool_0",
    "spotify_api_tool_1",
    "spotify_api_tool_2",
  ]);
  expect(group?.keepOff).toBe(false);
});

test("a group without Allow shows Ask where Allow was saved, and no Allow choice", () => {
  const permissions = change(NOTHING, {
    group: "spotify/g0",
    setting: { reads: "allow", writes: "allow", upTo: 2 },
  });
  const [group] = groupsFor(loaded, permissions);
  expect(group?.chosen.reads).toBe("ask");
  expect(group?.chosen.writes).toBe("ask");
  expect(ASK_MOST.map(({ value }) => value)).toEqual(["off", "ask"]);
  expect(NO_ALLOW).toContain("No Allow here");
});
