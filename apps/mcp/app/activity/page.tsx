import { requireOwner } from "../../auth/clerk";
import { listCalls } from "../../db/activity";
import { Untrusted } from "../untrusted";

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
                {call.errorMessage === null ? (
                  "OK"
                ) : (
                  <Untrusted text={call.errorMessage} />
                )}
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
