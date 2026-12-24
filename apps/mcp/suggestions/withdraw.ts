import type { EmptyRequest } from "../db/suggestions";
import { withdraw } from "../decisions/ask";

/**
 * Takes requests with nothing left in them out of Approvals, and out of its
 * number in the menu. One that this misses goes as soon as the owner looks.
 */
export async function withdrawEmpty(
  empty: readonly EmptyRequest[],
): Promise<void> {
  for (const { userId, kind, request } of empty) {
    await withdraw(userId, kind, request);
  }
}
