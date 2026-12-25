import { expect, test } from "bun:test";
import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { mayCall, mayHear } from "../apps/mcp/access/may-call";
import {
  change,
  NOTHING,
  type Permissions,
} from "../apps/mcp/access/permissions";
import { firstPresets, standard } from "../apps/mcp/access/presets";
import { toolboxes } from "../apps/mcp/toolboxes";
import { columnsOf } from "./columns-of";

const read: Tool = {
  startsOff: true,
  ...defineTool({
    name: "spotify_new_read",
    description: "An invented read.",
    input: z.object({}),
    effect: "read",
    async run() {
      return {};
    },
  }),
};
const write: Tool = {
  startsOff: true,
  ...defineTool({
    name: "spotify_new_write",
    description: "An invented write.",
    input: z.object({}),
    effect: "write",
    careful: false,
    action: () => "change something",
    async run() {
      return {};
    },
  }),
};
const api: Tool = {
  ...write,
  startsOff: undefined,
  name: "spotify_api_new_write",
  fromApi: { group: "spotify/test", since: 1 },
};
const box = {
  service: "spotify",
  label: "Spotify",
  access: "allow",
  tools: [read, write],
} as const;
const agent = (permissions: Permissions) =>
  ({ kind: "agent", isWaiting: false, permissions }) as const;
const machine = {
  kind: "machine",
  userId: "owner",
  machineId: "machine",
} as const;
const withColumns = change(NOTHING, ...columnsOf("spotify", "allow", "allow"));

test("API tools are off for existing agents, new agents and every built-in preset even with their column on Allow", () => {
  expect(standard().columns.get("spotify")?.writes).toBe("allow");
  for (const permissions of [
    withColumns,
    standard(),
    ...firstPresets().map(({ permissions }) => permissions),
  ]) {
    expect(mayCall(agent(permissions), box, api)).toBe("refuse");
    const both = change(permissions, ...columnsOf("spotify", "allow", "allow"));
    expect(mayCall(agent(both), box, api)).toBe("refuse");
  }
});

test("only a grant for this version of a call or its group counts", () => {
  const withGroup = change(withColumns, {
    group: "spotify/test",
    setting: { reads: "off", writes: "allow", upTo: 1 },
  });
  const newer = { ...api, fromApi: { group: "spotify/test", since: 2 } };
  expect(mayCall(agent(withGroup), box, api)).toBe("run");
  expect(mayCall(agent(withGroup), box, newer)).toBe("refuse");

  const own = change(withGroup, { tool: api.name, since: 1, setting: "ask" });
  expect(mayCall(agent(own), box, api)).toBe("ask");
  expect(mayCall(agent(own), box, newer)).toBe("refuse");

  const old = change(withColumns, { tool: api.name, setting: "allow" });
  expect(mayCall(agent(old), box, api)).toBe("refuse");
  expect(mayCall(machine, box, api)).toBe("refuse");
});

test("hand-made tools that start off never follow their column and only Reads run for a machine", () => {
  for (const permissions of [
    withColumns,
    standard(),
    ...firstPresets().map(({ permissions }) => permissions),
  ]) {
    for (const one of [read, write]) {
      const both = change(
        permissions,
        ...columnsOf("spotify", "allow", "allow"),
      );
      expect(mayCall(agent(both), box, one)).toBe("refuse");
      const on = change(both, { tool: one.name, setting: "allow" });
      expect(mayCall(agent(on), box, one)).toBe("run");
      expect(
        mayCall(
          agent(change(on, { tool: one.name, setting: undefined })),
          box,
          one,
        ),
      ).toBe("refuse");
    }
  }
  expect(mayCall(machine, box, read)).toBe("run");
  expect(mayCall(machine, box, write)).toBe("refuse");
});

test("a new hand-made Read only affects what an agent hears once it has its own setting", () => {
  expect(mayHear(agent(withColumns), box, write)).toBe(true);
  const turnedOff = change(withColumns, { tool: read.name, setting: "off" });
  expect(mayHear(agent(turnedOff), box, write)).toBe(false);
});

test("new hand-made tools must start Off", async () => {
  const existing = (
    await Bun.file(new URL("./hand-made-tools.txt", import.meta.url)).text()
  )
    .trim()
    .split("\n");
  const without = toolboxes.flatMap(({ tools }) =>
    tools
      .filter(({ startsOff, fromApi }) => !startsOff && !fromApi)
      .map(({ name }) => name),
  );
  expect(without.filter((name) => !existing.includes(name))).toEqual([]);
});

test("an API Write needs the connector's hand-made Reads as well as its group's Reads", () => {
  const knownRead = { ...read, startsOff: undefined };
  const toolbox = { ...box, tools: [knownRead, api] };
  const writeOnly = change(NOTHING, {
    tool: api.name,
    setting: "allow",
    since: 1,
  });
  expect(mayCall(agent(writeOnly), toolbox, api)).toBe("run");
  expect(mayHear(agent(writeOnly), toolbox, api)).toBe(false);
  expect(mayHear(agent(withColumns), toolbox, api)).toBe(true);
});
