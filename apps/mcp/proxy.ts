import "./auth/secret-key";

import { clerkMiddleware } from "@clerk/nextjs/server";
import { ownAddress } from "./own-address";

/**
 * Gives pages Clerk's session. Each page then calls requireOwner itself.
 *
 * Only a session that Clerk made for this site counts. Any site next to ours on
 * the same domain can leave a cookie here, and some have a Clerk of their own.
 * Without an address of our own, this throws and no page opens.
 */
export default clerkMiddleware(
  () => {},
  () => ({ authorizedParties: [ownAddress()] }),
);

// The API is left out: its routes check their own tokens.
export const config = { matcher: ["/((?!api/|_next/|.*\\.).*)"] };
