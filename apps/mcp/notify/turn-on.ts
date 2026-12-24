import { createECDH } from "node:crypto";
import { z } from "zod";
import { addDevice } from "../db/devices";
import { isPushAddress } from "./address";

/** Whether a browser's public key is one, so that nothing is saved that could never be sent to. */
function isPublicKey(key: string): boolean {
  try {
    const pair = createECDH("prime256v1");
    pair.generateKeys();
    pair.computeSecret(Buffer.from(key, "base64url"));
    return true;
  } catch {
    return false;
  }
}

const deviceSchema = z.object({
  /** "iPhone", "Chrome on a Mac". */
  name: z
    .string()
    .trim()
    .regex(/^[\w ]{1,40}$/),
  address: z.string().max(2_000),
  key: z.base64url().max(200).refine(isPublicKey),
  secret: z
    .base64url()
    .max(100)
    .refine((secret) => Buffer.from(secret, "base64url").length === 16),
  /** The device that this browser was before. */
  replaces: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

/** Saves where notifications go for a browser. False when its push service isn't one that we send to. */
export async function turnOn(userId: string, input: unknown): Promise<boolean> {
  const { name, replaces, ...subscription } = deviceSchema.parse(input);
  const { address } = subscription;
  if (!isPushAddress(address)) return false;
  await addDevice(userId, { address, name, subscription, replaces });
  return true;
}
