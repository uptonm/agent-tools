import { ToolError } from "@agent-tools/internal";

/** A change that was checked against what is there now, and that nobody has made yet. */
export interface Plan {
  /**
   * What is there now and what would change, for whoever has to confirm it. An
   * approved call only runs while this is still the same, so it leaves out what
   * moves by itself: who is connected, watts, and addresses that change.
   */
  description: string;
  apply(): Promise<object>;
}

export const refuse = (message: string) =>
  new ToolError("invalid_input", message);

export const ALREADY = "It's already like that. Nothing was changed.";

export const lines = (...parts: (string | undefined)[]) =>
  parts.filter((part) => part !== undefined).join("\n");

/** "1 client", "2 clients". */
export const count = (number: number, what: string) =>
  `${number} ${what}${number === 1 ? "" : "s"}`;
