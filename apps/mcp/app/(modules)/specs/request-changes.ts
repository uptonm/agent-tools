"use server";

import { requireOwner } from "../../../auth/clerk";
import { requestRevision } from "./review-feedback";

export async function requestChanges(input: unknown) {
  return requestRevision(await requireOwner(), input);
}
