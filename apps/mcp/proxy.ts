import { clerkMiddleware } from "@clerk/nextjs/server";

/** Gives pages Clerk's session. Each page then calls requireOwner itself. */
export default clerkMiddleware();

// The API is left out: its routes check their own tokens.
export const config = { matcher: ["/((?!api/|_next/|.*\\.).*)"] };
