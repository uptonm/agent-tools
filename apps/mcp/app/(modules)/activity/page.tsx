import { requireOwner } from "../../../auth/clerk";
import { listCalls } from "../../../db/activity";
import type { ApprovalStatus, Via } from "../../../db/schema";
import { PlainPage } from "../../plain-page";
import { Untrusted } from "../../untrusted";

type Call = Awaited<ReturnType<typeof listCalls>>[number];

const VIA: Record<Via, string> = { cli: "CLI", mcp: "MCP" };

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

export const metadata = { title: "Activity" };

export default async function Activity() {
  const calls = await listCalls(await requireOwner());
  return (
    <PlainPage title="Activity">
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Who</th>
            <th>Via</th>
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
              <td>{call.via && VIA[call.via]}</td>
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
    </PlainPage>
  );
}
