import type { z } from "zod";

/**
 * What a token says about itself. Undefined when it says something else. Only
 * for a token that came from the service itself: this checks no signature.
 */
export function readClaims<Schema extends z.ZodType>(
  token: string,
  schema: Schema,
): z.output<Schema> | undefined {
  try {
    const [, claims = ""] = token.split(".");
    const text = Buffer.from(claims, "base64url").toString();
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}
