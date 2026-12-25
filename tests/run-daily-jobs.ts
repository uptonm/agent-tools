/**
 * What `clock` does at the first look of a day on which no daily job has run
 * yet. The local stack runs this with the hosted app's settings, because a
 * test can't make the site's own look find something due: the note is in that
 * process, and the daily jobs are only due once.
 */
import { look } from "../apps/mcp/clock/look";
import { db } from "../apps/mcp/db/client";
import { jobs as rows } from "../apps/mcp/db/schema/clock";
import { jobs } from "../apps/mcp/jobs";

await db().delete(rows);
// Without a note, a look only asks at the start of an hour.
const startOfHour = new Date();
startOfHour.setUTCMinutes(0, 0, 0);
const noCache = { get: async () => null, set: async () => {} };
const woke = await look(jobs, startOfHour, noCache);
process.exit(woke ? 0 : 1);
