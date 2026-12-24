/**
 * A change, worked out against what is there now. The plan is made twice: once
 * for whoever has to confirm it, and again right before it's done.
 */
export interface Plan {
  /** What is there now, and what would change. */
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
  preview: async (input: Input, context: Context) =>
    (await plan(context, input)).description,
  run: async (input: Input, context: Context) =>
    (await plan(context, input)).apply(),
});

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
