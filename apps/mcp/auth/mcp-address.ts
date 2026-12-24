import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";
import { settings } from "../settings";

/**
 * Where agents connect to. Their tokens have to name exactly this address, so
 * it comes from the settings: whoever sends a request chooses its Host header.
 */
export function mcpAddress(): string {
  const host = settings().VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) throw new Error("VERCEL_PROJECT_PRODUCTION_URL is missing.");
  return `https://${host}/api/mcp`;
}

/** Where an agent reads how to sign in. */
export const signInGuideAddress = () =>
  getOAuthProtectedResourceMetadataUrl(new URL(mcpAddress()));

/** What an agent asks Clerk for: who the user is, and no more. */
export const AGENT_SCOPE = "profile";
