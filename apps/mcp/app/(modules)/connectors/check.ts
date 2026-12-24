import type { Connector, ToolResult } from "@agent-tools/internal";
import { cache } from "react";
import { checkConnector } from "../../../calls/check-connector";

/** Asks the service, once for each page. */
export const check = cache(checkConnector);

export type Failed = Extract<ToolResult, { ok: false }>;

/** What's wrong, in a word or two. */
export function problemOf({ connection }: Connector, { error }: Failed) {
  switch (error.code) {
    case "unauthorized":
      return connection ? "Sign-in expired" : "Key refused";
    case "home_box_offline":
      return "Waiting";
    case "home_box_outdated":
      return "Needs an update";
    default:
      return "Not working";
  }
}
