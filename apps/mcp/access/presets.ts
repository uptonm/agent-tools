import { type PartId, partsOf, type Setting } from "@agent-tools/internal";
import { toolboxes } from "../toolboxes";
import { OFF, type Permissions } from "./permissions";

export interface NewPreset {
  readonly name: string;
  /** What it's for. */
  readonly about: string;
  /** What it doesn't name is off. */
  readonly permissions: Permissions;
}

const allParts = () => toolboxes.flatMap(partsOf);

/** With two columns for everything that this version has. What `permissions` doesn't name is off. */
export const fillIn = (permissions: Permissions): Permissions => ({
  ...permissions,
  columns: new Map(
    allParts().map(({ id }) => [id, permissions.columns.get(id) ?? OFF]),
  ),
});

/** What it names has its Reads on Allow, and these Writes. Everything else is off. */
function withWrites(writes: Partial<Record<PartId, Setting>>): Permissions {
  const parts = allParts().flatMap(({ id, tools, startOnAsk = [] }) => {
    const setting = writes[id];
    return setting
      ? [
          {
            id,
            writes: setting,
            startOnAsk: startOnAsk.filter((name) =>
              tools.some(
                (tool) =>
                  tool.name === name && !tool.startsOff && !tool.fromApi,
              ),
            ),
          },
        ]
      : [];
  });
  const onAllow = parts.filter(({ writes }) => writes === "allow");
  return {
    columns: new Map(
      parts.map(({ id, writes }) => [id, { reads: "allow", writes }]),
    ),
    tools: new Map(
      onAllow.flatMap(({ startOnAsk }) =>
        startOnAsk.map((tool) => [tool, "ask"] as const),
      ),
    ),
  };
}

/** The first preset. It also has connectors that aren't set up yet: an agent can't use those before they are. */
export const standard = (): Permissions =>
  withWrites(
    Object.fromEntries(
      allParts()
        .filter(({ startsWith }) => startsWith !== "off")
        .map(({ id, startsWith }) => [id, startsWith]),
    ),
  );

/** The presets that come with Agent Tools, in their order on the page. Each owner gets copies, to change or delete. */
export const firstPresets = (): readonly NewPreset[] => [
  { name: "Standard", about: "Most agents", permissions: standard() },
  {
    name: "Look only",
    about: "Trying one out",
    permissions: withWrites({
      github: "off",
      linear: "off",
      vercel: "off",
      cloudflare: "off",
    }),
  },
  {
    name: "Assistant",
    about: "Mail, calendar, home",
    permissions: withWrites({
      "google/gmail": "ask",
      "google/calendar": "ask",
      "google/drive": "ask",
      assistant: "allow",
      sonos: "allow",
      spotify: "allow",
    }),
  },
  {
    name: "Builder",
    about: "Code and projects",
    permissions: withWrites({
      github: "allow",
      clerk: "ask",
      vercel: "ask",
      linear: "allow",
      cloudflare: "ask",
    }),
  },
];
