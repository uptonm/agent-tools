import { createECDH } from "node:crypto";
import { z } from "zod";
import { addDevice } from "../db/devices";
import { pushAddressOf } from "./address";

/**
 * Whether a browser's public key is one, so that nothing is saved that could
 * never be sent to. Browsers have it in the long form: a 4, and then a point.
 */
function isPublicKey(key: string): boolean {
  const bytes = Buffer.from(key, "base64url");
  if (bytes.length !== 65 || bytes[0] !== 4) return false;
  try {
    const pair = createECDH("prime256v1");
    pair.generateKeys();
    pair.computeSecret(bytes);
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
  const { name, replaces, ...given } = deviceSchema.parse(input);
  const address = pushAddressOf(given.address);
  if (!address) return false;
  const subscription = { ...given, address };
  await addDevice(userId, { address, name, subscription, replaces });
  return true;
}
