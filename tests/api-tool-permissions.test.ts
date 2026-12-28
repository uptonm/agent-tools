import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { mayCall, mayHear } from "../apps/mcp/access/may-call";
import {
  change,
  mayAlwaysAllow,
  NOTHING,
  offersAlwaysAllow,
  type Permissions,
} from "../apps/mcp/access/permissions";
import { firstPresets, standard } from "../apps/mcp/access/presets";
import { toolboxes } from "../apps/mcp/toolboxes";
import { columnsOf } from "./columns-of";

const read: Tool = {
  ...defineTool({
    startsOff: true,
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
  ...defineTool({
    startsOff: true,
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
const capped: Tool = {
  ...write,
  startsOff: undefined,
  name: "spotify_api_change_rules",
  fromApi: { group: "spotify/rules", since: 1, mostIs: "ask" },
};
const cappedRead: Tool = {
  ...read,
  startsOff: undefined,
  careful: undefined,
  name: "spotify_api_read_rules",
  effect: "read",
  fromApi: { group: "spotify/rules", since: 1, mostIs: "ask" },
};
const testBox = {
  service: "spotify",
  label: "Test",
  access: "allow",
  tools: [read],
  apiTools: [capped, cappedRead],
} as const;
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
  const toolbox = { ...box, tools: [knownRead], apiTools: [api] };
  const writeOnly = change(NOTHING, {
    tool: api.name,
    setting: "allow",
    since: 1,
  });
  expect(mayCall(agent(writeOnly), toolbox, api)).toBe("run");
  expect(mayHear(agent(writeOnly), toolbox, api)).toBe(false);
  expect(mayHear(agent(withColumns), toolbox, api)).toBe(true);
});

test("a new Read still counts when its column is Off", () => {
  expect(mayHear(agent(NOTHING), box, write)).toBe(false);
});

test("an Off override survives a new version and a refreshed group", () => {
  const granted = change(
    withColumns,
    { tool: api.name, since: 1, setting: "off" },
    {
      group: "spotify/test",
      setting: { reads: "allow", writes: "allow", upTo: 2 },
    },
  );
  expect(
    mayCall(agent(granted), box, {
      ...api,
      fromApi: { group: "spotify/test", since: 2 },
    }),
  ).toBe("refuse");
});

test("a startOnAsk tool cannot also start Off", () => {
  for (const { startOnAsk = [], tools } of connectors) {
    for (const name of startOnAsk) {
      expect(
        tools.find((tool) => tool.name === name)?.startsOff,
      ).toBeUndefined();
    }
  }
});

test("an invalid version or another connector's group cannot give access", () => {
  const granted = change(
    withColumns,
    { tool: api.name, setting: "allow" },
    {
      group: "spotify/test",
      setting: { reads: "allow", writes: "allow", upTo: 2 },
    },
    {
      group: "unifi/test",
      setting: { reads: "allow", writes: "allow", upTo: 2 },
    },
  );
  for (const since of [
    0,
    1.5,
    NaN,
    undefined as unknown as number,
    "1" as unknown as number,
  ]) {
    expect(
      mayCall(agent(granted), box, {
        ...api,
        fromApi: { group: "spotify/test", since },
      }),
    ).toBe("refuse");
  }
  expect(
    mayCall(agent(granted), box, {
      ...api,
      fromApi: { group: "unifi/test", since: 1 },
    }),
  ).toBe("refuse");
  for (const upTo of [
    0,
    1.5,
    Number.NaN,
    undefined as unknown as number,
    "2" as unknown as number,
  ]) {
    const bad = change(withColumns, {
      group: "spotify/test",
      setting: { reads: "allow", writes: "allow", upTo },
    });
    expect(mayCall(agent(bad), box, api)).toBe("refuse");
  }
});

test("a group without Allow reads a saved Allow as Ask", () => {
  const groupAllow = change(NOTHING, {
    group: "spotify/rules",
    setting: { reads: "allow", writes: "allow", upTo: 1 },
  });
  expect(mayCall(agent(groupAllow), testBox, capped)).toBe("ask");
  const ownAllow = change(NOTHING, {
    tool: capped.name,
    setting: "allow",
    since: 1,
  });
  expect(mayCall(agent(ownAllow), testBox, capped)).toBe("ask");
  const preset: Permissions = {
    ...NOTHING,
    groups: new Map([
      ["spotify/rules", { reads: "allow", writes: "allow", upTo: 1 }],
    ]),
  };
  expect(mayCall(agent(preset), testBox, cappedRead)).toBe("ask");
  expect(mayHear(agent(groupAllow), testBox, capped)).toBe(false);
  expect(mayAlwaysAllow(capped)).toBe(false);
  expect(mayAlwaysAllow(api)).toBe(true);
  expect(offersAlwaysAllow("ask", capped)).toBe(false);
  expect(offersAlwaysAllow("ask", api)).toBe(true);
});

test("the Standard preset cannot turn on a startOnAsk tool that starts Off", () => {
  const spotify = toolboxes.find(({ service }) => service === "spotify");
  if (!spotify || !("runsOn" in spotify))
    throw new Error("No Spotify connector.");
  const { tools, startOnAsk } = spotify;
  Reflect.set(spotify, "tools", [...tools, write]);
  Reflect.set(spotify, "startOnAsk", [write.name]);
  try {
    expect(mayCall(agent(standard()), box, write)).toBe("refuse");
  } finally {
    Reflect.set(spotify, "tools", tools);
    Reflect.set(spotify, "startOnAsk", startOnAsk);
  }
});

test("the five approved Clerk tools follow their new top-level row, absent from saved permissions", () => {
  const clerk = toolboxes.find(({ service }) => service === "clerk");
  if (!clerk) throw new Error("Missing Clerk");
  const builder = firstPresets().find(({ name }) => name === "Builder");
  if (!builder) throw new Error("Missing Builder");
  expect(clerk.tools).toHaveLength(5);
  for (const tool of clerk.tools) {
    expect(mayCall(agent(withColumns), clerk, tool)).toBe("refuse");
    expect(mayCall(agent(standard()), clerk, tool)).toBe("refuse");
    expect(mayCall(agent(builder.permissions), clerk, tool)).toBe(
      tool.effect === "read" ? "run" : "ask",
    );
    expect(mayCall(machine, clerk, tool)).toBe("run");
  }
});
