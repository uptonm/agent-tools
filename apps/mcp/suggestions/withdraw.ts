import type { OneRequest } from "../db/suggestions";
import { withdraw } from "../decisions/ask";
import { note } from "../server/note";

/**
 * Takes requests with nothing left in them out of Approvals, and out of its
 * number in the menu. It never throws, because what emptied them has worked
 * already. One that this misses goes as soon as the owner looks.
 */
export async function withdrawEmpty(
  empty: readonly OneRequest[],
): Promise<void> {
  await Promise.all(
    empty.map(({ userId, kind, request }) =>
      note("that a request has nothing left in it", () =>
        withdraw(userId, kind, request),
      ),
    ),
  );
}
