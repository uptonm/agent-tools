import { seal, ToolError, unseal } from "@agent-tools/internal";
import { z } from "zod";
import { withDaemonDatabase } from "../db/client";
import { peerTunnel, registry } from "../db/daemons";
import { settings } from "../server/settings";
import { askHomeBox, openHomeBox } from "./request";

/** T3 Connect stays the final hop. The daemon carries the queue arguments
 * sealed even inside the tunnel: neither worker prompts nor the OAuth token
 * are for the daemon. Accept only this call, including its original arguments. */
export const relayFor =
  (userId: string) =>
  (tool: string, input: Readonly<Record<string, unknown>>) =>
    withDaemonDatabase(async () => {
      const enrolled = await registry(userId);
      const peers = enrolled.filter(
        (d) => d.environment !== null && d.environment === input.environmentId,
      );
      // A replacement or revoked binding takes precedence over an older
      // rollback. Only an explicit rollback skips the default daemon.
      const peer = peers.find((d) => !d.legacy && !d.revoked);
      if (!peer && peers.some((d) => d.revoked))
        throw new ToolError("unauthorized", "This daemon is unavailable.");
      if (
        !peer &&
        (peers.length > 0 ||
          !enrolled.some((d) => !d.legacy && d.environment === null))
      )
        return undefined;
      const box = peer
        ? await peerTunnel(userId, peer.id)
        : await openHomeBox(userId);
      if (!box)
        throw new ToolError("unauthorized", "This daemon is unavailable.");
      const label = JSON.stringify(["daemon relay", userId, tool]);
      const key = settings().KEY_ENCRYPTION_KEY;
      const payload = seal(key, label, JSON.stringify(input));
      const reply = await askHomeBox(
        box,
        { kind: "relay", tool, payload },
        { name: "T3 relay", isRead: true },
      );
      const parsed = z
        .strictObject({
          jsonrpc: z.literal("2.0"),
          id: z.literal(1),
          method: z.literal("tools/call"),
          params: z.strictObject({
            name: z.literal(tool),
            arguments: z.literal(payload),
          }),
        })
        .safeParse(reply.output());
      if (!parsed.success)
        throw new ToolError(
          "unauthorized",
          "The daemon did not return this T3 request.",
        );
      const args = z
        .record(z.string(), z.unknown())
        .parse(JSON.parse(unseal(key, label, parsed.data.params.arguments)));
      return { ...parsed.data, params: { name: tool, arguments: args } };
    });
