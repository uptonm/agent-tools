import { defaultLevels, levelsFrom } from "./levels";
import type { Levels } from "./may-call";

export interface NewPreset {
  readonly name: string;
  /** What it's for. */
  readonly about: string;
  /** What it doesn't name is off. */
  readonly levels: Levels;
}

/** The presets that come with Agent Tools, in their order on the page. Each owner gets copies, to change or delete. */
export const firstPresets = (): readonly NewPreset[] => [
  { name: "Standard", about: "Most agents", levels: defaultLevels() },
  {
    name: "Look only",
    about: "Trying one out",
    levels: levelsFrom({
      github: "read",
      linear: "read",
      vercel: "read",
      cloudflare: "read",
    }),
  },
  {
    name: "Assistant",
    about: "Mail, calendar, home",
    levels: levelsFrom({
      "google/gmail": "ask",
      "google/calendar": "ask",
      "google/drive": "ask",
      assistant: "allow",
      sonos: "allow",
    }),
  },
  {
    name: "Builder",
    about: "Code and projects",
    levels: levelsFrom({
      github: "ask",
      vercel: "ask",
      linear: "ask",
      cloudflare: "ask",
    }),
  },
];
