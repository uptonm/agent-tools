import { giveClerkItsKey } from "../server/settings";

/**
 * TEMPORARY, see clerkApi in settings.ts. Whoever loads Clerk's server code
 * loads this first: it reads its key once, and that's when it's loaded.
 */
giveClerkItsKey();
