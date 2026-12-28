import { delegatedDecisions, delegatedIdentity } from "../db/approval-answers";
import { decisionIdAbout } from "../db/decisions";

/** Who decided a part's own request. The saved approval contents stay in Approvals. */
export async function delegationAbout(
  userId: string,
  kind: string,
  about: string,
) {
  const id = await decisionIdAbout(userId, kind, about);
  if (!id) return undefined;
  const delegated = (await delegatedDecisions(userId, [id])).get(id);
  return (
    delegated && {
      ...delegatedIdentity(delegated),
      at: delegated.answeredAt.toISOString(),
    }
  );
}
