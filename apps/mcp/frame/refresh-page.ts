"use server";

import { refresh } from "next/cache";

/** Refresh the current route's dynamic data and let the caller catch a failed request. */
export async function refreshPage() {
  refresh();
}
