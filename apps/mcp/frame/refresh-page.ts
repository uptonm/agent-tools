"use server";

import { refresh } from "next/cache";
import { requireOwner } from "../auth/clerk";

/** Refresh the current route's dynamic data and let the caller catch a failed request. */
export async function refreshPage() {
  await requireOwner();
  refresh();
}
