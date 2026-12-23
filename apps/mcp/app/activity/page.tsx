import { requireOwner } from "../../auth/clerk";
import { listCalls } from "../../db/activity";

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
              <td>{call.machine}</td>
              <td>
                <code>{call.tool}</code>
              </td>
              <td>{call.errorMessage ?? "OK"}</td>
              <td>{call.durationMs} ms</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>The last 100 calls. Rehearsal C, must never go live. Calls are kept for 30 days.</p>
    </>
  );
}
