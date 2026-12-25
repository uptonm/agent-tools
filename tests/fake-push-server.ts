import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  type ECDH,
  hkdfSync,
  randomBytes,
  randomUUID,
  verify,
} from "node:crypto";

/** The pair that the site signs with, in tests. */
export function makePushKeys() {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  return {
    WEB_PUSH_PUBLIC_KEY: pair.getPublicKey("base64url"),
    WEB_PUSH_PRIVATE_KEY: pair.getPrivateKey("base64url"),
  };
}

export interface Shown {
  title: string;
  body: string;
  navigate: string;
  tag: string;
  renotify: boolean;
  silent: boolean;
}

/** One notification as a push service gets it. */
interface Delivery {
  readonly path: string;
  readonly headers: Headers;
  readonly body: Buffer;
}

/** What RFC 8291 has a browser do with it. */
export function decrypt(body: Buffer, pair: ECDH, secret: Buffer): string {
  const salt = body.subarray(0, 16);
  const end = 21 + body.readUInt8(20);
  const theirs = body.subarray(21, end);
  const derive = (key: Buffer, salt: Buffer, info: Buffer, bytes: number) =>
    Buffer.from(hkdfSync("sha256", key, salt, info, bytes));
  const info = [Buffer.from("WebPush: info\0"), pair.getPublicKey(), theirs];
  const shared = pair.computeSecret(theirs);
  const key = derive(shared, secret, Buffer.concat(info), 32);
  const derived = (name: string, bytes: number) =>
    derive(key, salt, Buffer.from(`Content-Encoding: ${name}\0`), bytes);
  const decipher = createDecipheriv(
    "aes-128-gcm",
    derived("aes128gcm", 16),
    derived("nonce", 12),
  );
  decipher.setAuthTag(body.subarray(-16));
  const text = Buffer.concat([
    decipher.update(body.subarray(end, -16)),
    decipher.final(),
  ]);
  const last = text.findLastIndex((byte) => byte !== 0);
  if (text[last] !== 2) throw new Error("It doesn't end as the last part.");
  return text.subarray(0, last).toString();
}

/** What the signature of a notification says, once it's checked. */
export function claimsOf(headers: Headers, publicKey: string) {
  const [, token = "", key] =
    headers.get("authorization")?.match(/^vapid t=(\S+), k=(\S+)$/) ?? [];
  if (key !== publicKey) throw new Error("Signed with another key.");
  const point = Buffer.from(publicKey, "base64url");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: point.subarray(1, 33).toString("base64url"),
    y: point.subarray(33).toString("base64url"),
  };
  const [header, claims = "", signature = ""] = token.split(".");
  const isValid = verify(
    "sha256",
    Buffer.from(`${header}.${claims}`),
    {
      key: createPublicKey({ key: jwk, format: "jwk" }),
      dsaEncoding: "ieee-p1363",
    },
    Buffer.from(signature, "base64url"),
  );
  if (!isValid) throw new Error("The signature is wrong.");
  return JSON.parse(Buffer.from(claims, "base64url").toString());
}

/** The push services of all four companies. */
export function startFakePush() {
  const deliveries: Delivery[] = [];
  /** What each address answers, by its path. Every other one takes it. */
  const answers = new Map<string, () => Response | Promise<Response>>();
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname: path } = new URL(request.url);
      const body = Buffer.from(await request.arrayBuffer());
      deliveries.push({ path, headers: request.headers, body });
      return answers.get(path)?.() ?? new Response(null, { status: 201 });
    },
  });

  /** A browser with notifications on, as far as it's concerned. */
  function addBrowser(host = "web.push.apple.com") {
    const pair = createECDH("prime256v1");
    pair.generateKeys();
    const secret = randomBytes(16);
    const path = `/${randomUUID()}`;
    const own = () =>
      deliveries.filter((each) => each.path === `/${host}${path}`);
    return {
      /** What it gives a site that asks. */
      subscription: {
        address: `https://${host}${path}`,
        key: pair.getPublicKey("base64url"),
        secret: secret.toString("base64url"),
      },
      deliveries: own,
      /** What it showed, oldest first. */
      shown: (): Shown[] =>
        own().map(
          ({ body }) => JSON.parse(decrypt(body, pair, secret)).notification,
        ),
      /** What its push service says from now on. */
      answer: (answer?: () => Response | Promise<Response>) =>
        answer
          ? answers.set(`/${host}${path}`, answer)
          : answers.delete(`/${host}${path}`),
    };
  }

  return {
    url: server.url.href,
    deliveries,
    addBrowser,
    stop: () => server.stop(true),
  };
}
