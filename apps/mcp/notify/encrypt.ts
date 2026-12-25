import {
  createCipheriv,
  createECDH,
  type ECDH,
  hkdfSync,
  randomBytes,
} from "node:crypto";

/** What a browser gave out to be sent to: where, and how to encrypt it. */
export interface Subscription {
  readonly address: string;
  /** The browser's public key. */
  readonly key: string;
  /** Only the browser and this site know it. */
  readonly secret: string;
}

/** Room for one part, which is all there ever is. */
const PART_BYTES = 4096;
/** Every push service takes this much. */
const MOST_BYTES = 4096;
/**
 * How long every message is, so that a push service can't tell from it how long
 * an agent's name is. More than any has needed: a longer one is sent as it is.
 */
const USUAL_BYTES = 2048;

/** What encrypting adds at the end. */
const TAG_BYTES = 16;

const derive = (key: Buffer, salt: Buffer, info: Buffer, bytes: number) =>
  Buffer.from(hkdfSync("sha256", key, salt, info, bytes));

function newPair(): ECDH {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  return pair;
}

/**
 * Encrypts text for one browser, as RFC 8291 has it. Nobody in between can read
 * it, the push service neither. `pair` and `salt` are new each time. Only a test
 * chooses them, or another length. Throws when the browser's key isn't one.
 */
export function encryptFor(
  { key, secret }: Subscription,
  text: string,
  pair = newPair(),
  salt = randomBytes(16),
  length = USUAL_BYTES,
): Buffer {
  const theirs = Buffer.from(key, "base64url");
  const ours = pair.getPublicKey();
  const shared = derive(
    pair.computeSecret(theirs),
    Buffer.from(secret, "base64url"),
    Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]),
    32,
  );
  const derived = (name: string, bytes: number) =>
    derive(shared, salt, Buffer.from(`Content-Encoding: ${name}\0`), bytes);
  const cipher = createCipheriv(
    "aes-128-gcm",
    derived("aes128gcm", 16),
    derived("nonce", 12),
  );
  const start = Buffer.alloc(5);
  start.writeUInt32BE(PART_BYTES);
  start.writeUInt8(ours.length, 4);
  const head = Buffer.concat([salt, start, ours]);
  // The 2 says that this is the last part. The browser drops it, and all zeros after it.
  const content = Buffer.concat([Buffer.from(text), Buffer.from([2])]);
  const rest = length - head.length - content.length - TAG_BYTES;
  const encrypted = Buffer.concat([
    head,
    cipher.update(content),
    cipher.update(Buffer.alloc(Math.max(rest, 0))),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  if (encrypted.length > MOST_BYTES) throw new Error("It's too long to send.");
  return encrypted;
}
