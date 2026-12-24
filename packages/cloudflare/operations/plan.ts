import { ToolError } from "@agent-tools/internal";

/** A change that was checked against what is there now, and that nobody has made yet. */
export interface Plan {
  /** What is there now and what would change, for whoever has to confirm it. */
  description: string;
  apply(): Promise<object>;
}

export const refuse = (message: string, preview?: string) =>
  new ToolError("invalid_input", message, { preview });

export const ALREADY = "It's already like that. Nothing was changed.";

export const lines = (...parts: (string | undefined)[]) =>
  parts.filter((part) => part !== undefined).join("\n");

/** Refuses to change something that Agent Tools can't work without. */
export const refuseOwn = (host: string, what: string) =>
  refuse(
    `Agent Tools itself needs ${host}, and ${what}. If you mean to, do it in Cloudflare's dashboard.`,
  );
