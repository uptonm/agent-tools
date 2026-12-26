/** Cloudflare's signed links and the values of stored variables. */
export function secretField(path: string, name: string): boolean {
  if (name === "signed_url" || name === "signedUrl") return true;
  if (name !== "value") return false;
  return /\/(?:pages\/projects|workers\/scripts|secrets_store)\b/.test(path);
}
