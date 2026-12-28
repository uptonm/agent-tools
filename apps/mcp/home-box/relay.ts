import { createHash } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { registry } from "../db/daemons";
import { askHomeBox, openHomeBox } from "./request";

/** Authenticate each queue call through the daemon without giving it the
 * owner's T3 bearer, worker prompts or a way to substitute another call. */
export const relayFor =
  (userId: string) =>
  async (tool: string, input: Readonly<Record<string, unknown>>) => {
    const enrolled = await registry(userId);
    if (!enrolled.length) return;
    const box = await openHomeBox(userId);
    const digest = createHash("sha256")
      .update(JSON.stringify([tool, input]))
      .digest("hex");
    const reply = await askHomeBox(
      box,
      { kind: "relay", tool, digest },
      { name: "T3 relay", isRead: true },
    );
    if (reply.output() !== digest)
      throw new ToolError(
        "unauthorized",
        "The daemon did not confirm this T3 request.",
      );
  };
