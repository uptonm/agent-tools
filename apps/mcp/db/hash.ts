import { createHash } from "node:crypto";

/** Only the hash of a token is stored, so reading the database doesn't give working ones. */
export const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");
