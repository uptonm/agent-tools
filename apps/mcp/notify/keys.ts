import {
  createECDH,
  createPrivateKey,
  type KeyObject,
  sign,
} from "node:crypto";
import { ownAddress } from "../server/own-address";
import { appSetting } from "../server/settings";

/** Says to a push service that a notification comes from this site. */
export interface PushKeys {
  /** A browser only takes notifications that are signed with the other half of this. */
  readonly publicKey: string;
  readonly privateKey: KeyObject;
}

/** Undefined when the two don't belong together. */
function pairOf(publicKey: string, privateKey: string): PushKeys | undefined {
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(privateKey, "base64url");
    const point = pair.getPublicKey();
    if (!point.equals(Buffer.from(publicKey, "base64url"))) return undefined;
    const jwk = {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url"),
      d: pair.getPrivateKey("base64url"),
    };
    return {
      publicKey: point.toString("base64url"),
      privateKey: createPrivateKey({ key: jwk, format: "jwk" }),
    };
  } catch {
    return undefined;
  }
}

/** Undefined without the two settings. Throws when only one is there, or they don't fit. */
export function readKeys(): PushKeys | undefined {
  const publicKey = appSetting("WEB_PUSH_PUBLIC_KEY");
  const privateKey = appSetting("WEB_PUSH_PRIVATE_KEY");
  if (!publicKey && !privateKey) return undefined;
  if (!publicKey) throw new Error("WEB_PUSH_PUBLIC_KEY isn't set.");
  if (!privateKey) throw new Error("WEB_PUSH_PRIVATE_KEY isn't set.");
  const keys = pairOf(publicKey, privateKey);
  if (keys) return keys;
  throw new Error(
    "WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY don't belong together.",
  );
}

/**
 * Undefined when this site sends no notifications. Then no page mentions them.
 * check-keys.ts lets no wrong pair get here. If one does, it counts as none.
 */
export function pushKeys(): PushKeys | undefined {
  try {
    return readKeys();
  } catch (error) {
    console.error(`No notifications: ${(error as Error).message}`);
    return undefined;
  }
}

/** Apple refuses more than a day. */
const HOURS_SIGNED = 12;

const encoded = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** The header for one push service, as RFC 8292 has it. */
export function signedFor(
  address: string,
  { publicKey, privateKey }: PushKeys,
): string {
  const claims = {
    aud: new URL(address).origin,
    exp: Math.floor(Date.now() / 1000) + HOURS_SIGNED * 3600,
    // Whom to ask when something is wrong. An email address works too, but the owner's is private.
    sub: ownAddress(),
  };
  const text = `${encoded({ typ: "JWT", alg: "ES256" })}.${encoded(claims)}`;
  const signature = sign("sha256", Buffer.from(text), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${text}.${signature.toString("base64url")}, k=${publicKey}`;
}
