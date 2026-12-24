import type { Level } from "@agent-tools/internal";
import type { Option } from "../../../design/choice";

/** What the site calls the levels, from the least to the most. */
export const LEVELS: (Option & { value: Level })[] = [
  { value: "off", label: "Off", about: "Can't see it" },
  { value: "read", label: "Look", about: "Sees everything, changes nothing" },
  { value: "ask", label: "Ask", about: "You approve changes" },
  { value: "allow", label: "Allow", about: "Changes by itself" },
];

export const labelOf = (level: Level) =>
  LEVELS.find(({ value }) => value === level)?.label;
