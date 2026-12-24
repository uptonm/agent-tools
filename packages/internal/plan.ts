import { ToolError } from "./errors";

/**
 * A change, worked out against what is there now. The plan is made twice: once
 * for whoever has to confirm it, and again right before it's done.
 */
export interface Plan {
  /**
   * What is there now, and what would change. An approved call only runs while
   * this is still the same, so it leaves out what moves by itself.
   */
  readonly description: string;
  apply(): Promise<unknown>;
}

/**
 * The `preview` and `run` of a tool that plans its change, so both always come
 * from the same place. Planning may only read. It refuses by throwing.
 */
export const planned = <Context, Input>(
  plan: (context: Context, input: Input) => Promise<Plan>,
) => ({
  async preview(input: Input, context: Context) {
    return (await plan(context, input)).description;
  },
  async run(input: Input, context: Context) {
    return (await plan(context, input)).apply();
  },
});

/** Stops a plan that can't or mustn't be carried out. `preview` is for whoever decides what to do instead. */
export const refuse = (message: string, preview?: string) =>
  new ToolError("invalid_input", message, { preview });

export const ALREADY = "It's already like that. Nothing was changed.";

/** A description, one line for each part that there is. */
export const lines = (...parts: (string | false | undefined)[]): string =>
  parts.filter((part) => part !== undefined && part !== false).join("\n");

/** "1 client", "2 clients". */
export const count = (number: number, what: string): string =>
  `${number} ${what}${number === 1 ? "" : "s"}`;

/** What a field holds. `null` and an empty text are both "none". */
type Shown = string | number | boolean | null;

export interface FieldChange {
  /** As a person would call it: "Due date". */
  readonly name: string;
  readonly before: Shown;
  /** Undefined when nobody asked to change it. */
  readonly after: Shown | undefined;
}

/** Longer ones, and ones with several lines, are easier to compare below each other. */
const LONGEST_IN_A_LINE = 80;

const show = (value: Shown): string => {
  if (value === null || value === "") return "none";
  return typeof value === "string" ? `"${value}"` : String(value);
};

const isLong = (value: Shown) =>
  typeof value === "string" &&
  (value.length > LONGEST_IN_A_LINE || value.includes("\n"));

/** What becomes different, for a plan's description. Leaves out what stays as it is, so it's empty when nothing changes. */
export const describeChanges = (changes: readonly FieldChange[]): string[] =>
  changes.flatMap(({ name, before, after }) => {
    if (after === undefined || show(before) === show(after)) return [];
    return isLong(before) || isLong(after)
      ? [`${name} now:\n${before || "none"}\n${name} then:\n${after || "none"}`]
      : [`${name}: ${show(before)} becomes ${show(after)}`];
  });
