import {
  columnOf,
  type Part,
  type PartId,
  partsOf,
  type Setting,
  type Tool,
} from "@agent-tools/internal";
import { type Toolbox, toolboxes } from "../toolboxes";
import { apiServiceOf } from "./machine-tools";
import { type Columns, OFF, type Permissions, settingOf } from "./permissions";

/**
 * For a rollback. The versions before this one had one level for a whole part,
 * and the first ones for a whole connector. They're still saved, so that such a
 * version never gives an agent more than it has here. All of this can go once
 * nobody would go back that far.
 */
export type Level = "off" | "read" | "ask" | "allow";

/** From the least to the most. */
const LEVELS: readonly Level[] = ["off", "read", "ask", "allow"];
const SETTINGS: readonly Setting[] = ["off", "ask", "allow"];

/** The one that allows the least. A level that this version doesn't know is off. */
export const lowest = (...levels: Level[]): Level =>
  LEVELS[Math.min(...levels.map((level) => LEVELS.indexOf(level)))] ?? "off";

const lower = (one: Setting, other: Setting): Setting =>
  SETTINGS[Math.min(SETTINGS.indexOf(one), SETTINGS.indexOf(other))] ?? "off";

const GAVE: Record<Level, Columns> = {
  off: OFF,
  read: { reads: "allow", writes: "off" },
  ask: { reads: "allow", writes: "ask" },
  allow: { reads: "allow", writes: "allow" },
};

/** They have careful words now, and ran on Allow without asking. All others with such words asked each time. */
const RAN_ON_ALLOW: readonly string[] = [
  "github_assign_issue",
  "github_comment_on_issue",
  "github_comment_on_pr",
  "github_merge_pr",
  "github_rerun_workflow",
  "github_review_pr",
];

/**
 * The highest level on which none of these tools could do more than now. Where
 * the one below it does the same for all of them, it's that one.
 */
const highest = (
  tools: readonly Tool[],
  now: (tool: Tool) => Setting,
  gave: (level: Level, tool: Tool) => Setting,
): Level =>
  LEVELS.findLast((level, index) => {
    const below = LEVELS[index - 1];
    const isSafe = tools.every((tool) => {
      const before = gave(level, tool);
      return lower(before, now(tool)) === before;
    });
    const givesMore =
      !below || tools.some((tool) => gave(level, tool) !== gave(below, tool));
    return isSafe && givesMore;
  }) ?? "off";

/** For the version with a level for each part. On Allow, some tools still asked. */
export const levelOfPart = (
  { id, tools }: Part,
  permissions: Permissions,
): Level =>
  highest(
    tools.filter((tool) => !tool.startsOff && !tool.fromApi),
    (tool) => settingOf(permissions, id, columnOf(tool), tool),
    (level, tool) => {
      const gave = GAVE[level][columnOf(tool)];
      const asked = tool.careful && !RAN_ON_ALLOW.includes(tool.name);
      return asked ? lower(gave, "ask") : gave;
    },
  );

/** For the version with a level for each connector. On Allow, nothing asked. */
export const levelWithoutParts = (
  toolbox: Toolbox,
  permissions: Permissions,
): Level =>
  lowest(
    ...partsOf(toolbox).map(({ id, tools }) =>
      highest(
        tools.filter((tool) => !tool.startsOff && !tool.fromApi),
        (tool) => settingOf(permissions, id, columnOf(tool), tool),
        (level, tool) => GAVE[level][columnOf(tool)],
      ),
    ),
  );

/**
 * What's left of these permissions where an older version saved another level
 * since: no more than that level gave, and no more than there was.
 */
export function lowerTo(
  levels: ReadonlyMap<PartId, Level>,
  permissions: Permissions,
): Permissions {
  if (levels.size === 0) return permissions;
  const { columns, tools } = permissions;
  const most = (part: PartId) => GAVE[levels.get(part) ?? "allow"];
  const places = new Map(
    toolboxes
      .flatMap(partsOf)
      .flatMap(({ id, tools }) =>
        tools.map((tool) => [tool.name, most(id)[columnOf(tool)]] as const),
      ),
  );
  return {
    ...permissions,
    columns: new Map(
      [...columns].map(([part, { reads, writes }]) => [
        part,
        {
          reads: lower(reads, most(part).reads),
          writes: lower(writes, most(part).writes),
        },
      ]),
    ),
    tools: new Map(
      [...tools].map(([name, setting]) => [
        name,
        apiServiceOf(name)
          ? setting
          : lower(setting, places.get(name) ?? "off"),
      ]),
    ),
  };
}
