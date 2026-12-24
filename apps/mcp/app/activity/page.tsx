import { requireOwner } from "../../auth/clerk";
import { listCalls } from "../../db/activity";
import type { ApprovalStatus } from "../../db/schema";
import { Untrusted } from "../untrusted";

type Call = Awaited<ReturnType<typeof listCalls>>[number];

/** What came of a call that needed the owner's approval. */
const ASKED: Record<ApprovalStatus, string> = {
  waiting: "Waits for your approval",
  denied: "You denied it",
  expired: "Ran out before you decided",
  cancelled: "Could no longer run",
  running: "You approved it, and it's running",
  done: "You approved it, and it ran",
  unknown: "You approved it, and it may have run",
};

function Result({ call }: { call: Call }) {
  const { approval, errorCode, errorMessage } = call;
  if (approval && errorCode === "approval_required") return ASKED[approval];
  return (
    <>
      {errorMessage === null ? "OK" : <Untrusted text={errorMessage} />}
      {approval && <small> You approved this.</small>}
    </>
  );
}

export default async function Activity() {
  const calls = await listCalls(await requireOwner());
  return (
    <>
      <h1>Activity</h1>
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Who</th>
            <th>Tool</th>
            <th>Result</th>
            <th>Took</th>
          </tr>
        </thead>
        <tbody>
          {calls.map((call) => (
            <tr key={call.id}>
              <td>{call.createdAt.toISOString()}</td>
              <td>
                {call.machine ?? (
                  <>
                    <Untrusted text={call.agent ?? ""} />{" "}
                    <small>
                      Agent at <Untrusted text={call.agentReturnsTo ?? ""} />
                    </small>
                  </>
                )}
              </td>
              <td>
                {/* As it was called, so not always a tool that exists. */}
                <Untrusted text={call.tool} />
              </td>
              <td>
                <Result call={call} />
              </td>
              <td>{call.durationMs} ms</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>The last 100 calls. Calls are kept for 30 days.</p>
    </>
  );
}
