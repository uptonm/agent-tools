import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";
import { ownAddress } from "../server/own-address";

/** Where agents connect to. Their tokens have to name exactly this address. */
export const mcpAddress = () => `${ownAddress()}/api/mcp`;

/** Where the owner says what each agent may do. */
export const agentsPage = () => `${ownAddress()}/agents`;

/** The same for one agent. */
export const agentPage = (agentId: string) => `${agentsPage()}/${agentId}`;

/** Where an agent reads how to sign in. */
export const signInGuideAddress = () =>
  getOAuthProtectedResourceMetadataUrl(new URL(mcpAddress()));

/** What an agent asks Clerk for: who the user is, and no more. */
export const AGENT_SCOPE = "profile";
