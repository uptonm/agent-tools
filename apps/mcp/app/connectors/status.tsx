import type { Connector } from "@agent-tools/internal";
import { checkConnector } from "../../check-connector";

/** What the service says about the saved values. */
export async function Status(props: { connector: Connector; userId: string }) {
  const result = await checkConnector(props.connector, props.userId);
  if (!result.ok) return <p>Not working. {result.error.message}</p>;
  const details = Object.values(Object(result.output)).filter(Boolean);
  return <p>Working. {details.join(", ")}</p>;
}
