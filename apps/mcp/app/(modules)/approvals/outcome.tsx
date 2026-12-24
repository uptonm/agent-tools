import type { ApprovalStatus } from "../../../db/schema";
import { Untrusted } from "../../untrusted";

const OUTCOMES: Record<ApprovalStatus, string> = {
  waiting: "Nothing was run. The request below says why.",
  done: "Approved, and done.",
  denied: "Denied. Nothing was changed.",
  expired: "This ran out before you decided. Nothing was changed.",
  cancelled:
    "This can't run any more, because the agent's access or the service's connection changed since. Nothing was changed.",
  running: "You approved this already, and it's still running.",
  unknown:
    "You approved this, but the server stopped before it had an answer. It may have been done, so check that first.",
};

/** What became of a request, and why the tool refused if it did. */
export function Outcome({
  status,
  refusal,
}: {
  status: ApprovalStatus;
  refusal: string | undefined;
}) {
  if (refusal === undefined) return OUTCOMES[status];
  return (
    <>
      Approved, but it didn't work: <Untrusted text={refusal} />
    </>
  );
}
