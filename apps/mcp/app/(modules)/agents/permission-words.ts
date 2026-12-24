import type { Column, Setting } from "@agent-tools/internal";
import type { Place } from "../../../access/permissions";
import type { Option } from "../../../design/choice";

/** What each setting means for a tool, from the least to the most. */
export const SETTINGS: (Option & { value: Setting })[] = [
  { value: "off", label: "Off", about: "Doesn't see it" },
  { value: "ask", label: "Ask", about: "Each call waits for you" },
  { value: "allow", label: "Allow", about: "Runs at once" },
];

export const COLUMNS: { column: Column; label: string }[] = [
  { column: "reads", label: "Reads" },
  { column: "writes", label: "Writes" },
];

/** What a form calls it: "reads:github", or "tool:github_merge_pr". */
export const fieldOf = (place: Place) =>
  "tool" in place ? `tool:${place.tool}` : `${place.column}:${place.part}`;

export const labelOf = (setting: Setting) =>
  SETTINGS.find(({ value }) => value === setting)?.label;

/** "1 set by itself", "2 set by themselves". */
export const byThemselves = (many: number) =>
  `${many} set by ${many === 1 ? "itself" : "themselves"}`;
