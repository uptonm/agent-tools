import { giveSession } from "./auth/clerk";

/** Each page then calls requireOwner itself. That's the lock, and this isn't. */
export default giveSession;

// The API is left out: its routes check their own tokens.
export const config = { matcher: ["/((?!api/|_next/|.*\\.).*)"] };
