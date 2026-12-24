import type { Connector } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { checkConnector } from "../../../check-connector";

interface Props {
  connector: Connector;
  userId: string;
  /** Shown when it doesn't work. */
  fix?: ReactNode;
}

/** What the service says about the saved values. */
export async function Status({ connector, userId, fix }: Props) {
  const result = await checkConnector(connector, userId);
  if (!result.ok) {
    return (
      <>
        <p>Not working. {result.error.message}</p>
        {fix}
      </>
    );
  }
  const details = Object.values(Object(result.output)).filter(Boolean);
  return <p>Working. {details.join(", ")}</p>;
}
