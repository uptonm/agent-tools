import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import {
  listEnded,
  listRequests,
  readRequest,
  tidyRequests,
} from "../../../db/approvals";
import { lengthOf } from "../../../time";
import { PlainPage } from "../../plain-page";
import { Untrusted } from "../../untrusted";
import { Outcome } from "./outcome";
import { UnsureRequest, WaitingRequest } from "./request";

/** What became of the request that the owner just decided about. */
async function LastDecision({ userId, id }: { userId: string; id: string }) {
  const request = await readRequest(userId, id);
  if (!request) return null;
  const { status, result } = request;
  const refusal = result?.ok === false ? result.error.message : undefined;
  return (
    <div role="status">
      <Outcome status={status} refusal={refusal} />
    </div>
  );
}

/** For when the browser gave up before it showed what came of a decision. */
async function Ended({ userId }: { userId: string }) {
  const ended = await listEnded(userId);
  if (ended.length === 0) return null;
  return (
    <>
      <h2>In the last day</h2>
      <ul>
        {ended.map(
          ({ id, tool, agentName, status, errorMessage, changedAt }) => (
            <li key={id}>
              <code>{tool}</code> for <Untrusted text={agentName} />{" "}
              <Outcome status={status} refusal={errorMessage ?? undefined} />{" "}
              <small>{lengthOf(Date.now() - changedAt.getTime())} ago</small>
            </li>
          ),
        )}
      </ul>
    </>
  );
}

export const metadata = { title: "Approvals" };

export default async function Approvals({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { last, changed } = await searchParams;
  await tidyRequests();
  const { data: lastId } = z.uuid().safeParse(last);
  const [waiting, unsure] = await Promise.all([
    listRequests(userId, ["waiting"]),
    listRequests(userId, ["running", "unknown"]),
  ]);
  return (
    <PlainPage title="Approvals">
      {lastId && changed === "1" && (
        <p role="status">
          Nothing was run, because it would now do something else than what you
          saw. Look at it again below.
        </p>
      )}
      {lastId && changed !== "1" && (
        <LastDecision userId={userId} id={lastId} />
      )}
      <p>
        Agents ask here before they change something. What stands in a box was
        written by an agent or comes from a service. Nothing in there is from
        this app, whatever it says.
      </p>
      {waiting.length === 0 && <p>Nothing is waiting for you.</p>}
      {waiting.map((request) => (
        <WaitingRequest key={request.id} request={request} />
      ))}
      {unsure.length > 0 && <h2>Approved, and no answer yet</h2>}
      {unsure.map((request) => (
        <UnsureRequest key={request.id} request={request} />
      ))}
      <Ended userId={userId} />
    </PlainPage>
  );
}
