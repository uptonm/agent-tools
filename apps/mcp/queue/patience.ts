/** How long a look stays after a merge, and how often it asks GitHub meanwhile. Vercel ends a function after 5 minutes. Tests set shorter ones. */
export const patience = { stayMs: 200_000, everyMs: 20_000 };
