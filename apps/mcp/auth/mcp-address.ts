import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";
import { ownAddress } from "../own-address";

/** Where agents connect to. Their tokens have to name exactly this address. */
export const mcpAddress = () => `${ownAddress()}/api/mcp`;

/** Where an agent reads how to sign in. */
export const signInGuideAddress = () =>
  getOAuthProtectedResourceMetadataUrl(new URL(mcpAddress()));

/** What an agent asks Clerk for: who the user is, and no more. */
export const AGENT_SCOPE = "profile";
