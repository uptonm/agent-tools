import { createPrivateKey, sign } from "node:crypto";
import { ToolError } from "@agent-tools/internal";

export interface AppCredential {
  readonly appId: string;
  /** The .pem file GitHub gives out, as text. */
  readonly privateKey: string;
}

const base64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Proves to GitHub that we are the App. Only good for asking for installation tokens. */
export function createAppJwt({ appId, privateKey }: AppCredential): string {
  // GitHub allows 10 minutes at most, and asks for a minute of slack on `iat`.
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: appId, iat: now - 60, exp: now + 300 };
  const unsigned = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url(claims)}`;
  try {
    const key = createPrivateKey(privateKey);
    const signature = sign("sha256", Buffer.from(unsigned), key);
    return `${unsigned}.${signature.toString("base64url")}`;
  } catch {
    // The cause is left out, in case it quotes the key.
    throw new ToolError(
      "unauthorized",
      "That isn't a private key. Use the whole .pem file from GitHub.",
    );
  }
}
