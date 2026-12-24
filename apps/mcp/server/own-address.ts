import { settings } from "./settings";

/** This app's own host name, when it's known. */
export const ownHost = (): string | undefined =>
  settings().VERCEL_PROJECT_PRODUCTION_URL;

/**
 * This app's own address, without a slash at the end. It comes from the
 * settings: whoever sends a request chooses its Host header.
 */
export function ownAddress(): string {
  const host = ownHost();
  if (!host) throw new Error("VERCEL_PROJECT_PRODUCTION_URL is missing.");
  return `https://${host}`;
}
