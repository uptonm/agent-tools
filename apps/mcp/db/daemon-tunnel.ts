import { randomBytes } from "node:crypto";
import { z } from "zod";
import { open, seal } from "../server/sealed";

/** An additional linked worker may already have a tunnel behind Access.
 * It never receives the home tunnel's credentials. */
export const tunnelSchema = z.strictObject({
  address: z
    .url({ protocol: /^https$/ })
    .transform((value) => new URL(value).origin),
  accessId: z.string().trim().min(1),
  accessSecret: z.string().trim().min(1),
});
export type Tunnel = z.output<typeof tunnelSchema>;

export function protectTunnel(userId: string, id: string, tunnel: Tunnel) {
  const token = `ahb_${randomBytes(32).toString("base64url")}`;
  return seal(userId, `daemon/${id}`, JSON.stringify({ ...tunnel, token }));
}

export function readTunnel(userId: string, id: string, encrypted: string) {
  const text = open(userId, `daemon/${id}`, encrypted);
  if (!text) throw new Error("Cannot open the daemon tunnel.");
  return {
    ...tunnelSchema.extend({ token: z.string() }).parse(JSON.parse(text)),
    identity: { userId, id },
  };
}
