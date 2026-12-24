import type { Connector } from "@agent-tools/internal";
import { findConnector } from "../../../calls/check-connector";

/** The connector that a form is about. */
export function connectorIn(form: FormData): Connector {
  const connector = findConnector(form.get("service"));
  if (!connector) throw new Error("No such connector.");
  return connector;
}
