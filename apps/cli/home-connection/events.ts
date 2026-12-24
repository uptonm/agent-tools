import { TOOL_ERROR_CODES } from "@agent-tools/internal";
import { z } from "zod";

/** The parts of an installation, in the order they're made. */
export const STEPS = [
  "cli",
  "user",
  "cloudflared",
  "unit",
  "sign-in",
  "start",
] as const;
export const stepSchema = z.enum(STEPS);
export type Step = z.output<typeof stepSchema>;

/** What a look at one thing found. */
const findingSchema = z.object({
  event: z.literal("found"),
  about: z.string(),
  /** `note` works for now. `problem` has to be solved first. */
  state: z.enum(["ok", "note", "problem"]),
  text: z.string(),
  /** What to do about it. */
  fix: z.string().optional(),
});
export type Finding = z.output<typeof findingSchema>;

/** What the part that runs as root tells the part that the user started, one line of JSON each. */
export const rootEventSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("done"), step: z.string(), text: z.string() }),
  z.object({
    event: z.literal("failed"),
    step: z.string().optional(),
    code: z.enum(TOOL_ERROR_CODES),
    message: z.string(),
  }),
  z.object({ event: z.literal("approve"), link: z.url(), code: z.string() }),
]);
export type RootEvent = z.output<typeof rootEventSchema>;

/** Everything the commands say. With --json, each is a line of its own. */
export type Event =
  | Finding
  | RootEvent
  | { event: "looking" }
  | {
      event: "planned";
      title: string;
      lines: { name: string; text: string }[];
      notes: string[];
    }
  | {
      event: "choose";
      link: string;
      machine: string;
      /** The page for the sign-in was just open, and may show the way. */
      isLedOn: boolean;
      /** The machine that Home Connection leads to now, if there is one. */
      insteadOf?: string | undefined;
    }
  | { event: "waiting" }
  /** After ctrl-c. */
  | { event: "stopping" }
  /** The last one. */
  | {
      event: "result";
      result:
        | "online"
        | "waiting"
        | "offline"
        | "done"
        /** It stopped before the end, and what's done stays. */
        | "unfinished"
        | "nothing-changed";
      text: string;
    };
