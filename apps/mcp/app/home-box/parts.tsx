import { Suspense } from "react";
import type { findHomeBox } from "../../db/home-box";
import { EXPLANATIONS } from "../../home-box/problems";
import { isOutdated } from "../../home-box/request";
import type { Sent } from "../../home-box/send";
import { ConnectorsAnswering } from "./connectors-answering";

type SavedBox = NonNullable<Awaited<ReturnType<typeof findHomeBox>>>;

/** What a failed hello says about the tunnel in front of `serve`. */
function tunnelStatus(sent: Sent): string {
  if ("reply" in sent) return "Online";
  switch (sent.problem) {
    case "tunnel":
    case "no-answer":
      return "Offline";
    case "access":
      return "Refused our service token";
    default:
      return "Online";
  }
}

function serveStatus(sent: Sent): string {
  if ("reply" in sent) return "Online";
  switch (sent.problem) {
    case "serve":
      return "Offline";
    case "tunnel":
    case "no-answer":
    case "access":
      return "Can't be reached";
    default:
      return "Refused us";
  }
}

/** Each part of the way to the devices, from the outside in. */
export function Parts(props: { box: SavedBox; sent: Sent; userId: string }) {
  const { box, sent, userId } = props;
  const isOnline = "reply" in sent;
  const lastSeen = box.lastSeenAt?.toISOString() ?? "never";
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Part</th>
            <th>Status</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Cloudflare Tunnel</th>
            <td>{tunnelStatus(sent)}</td>
            <td>{box.address}</td>
          </tr>
          <tr>
            <th>
              <code>agent-tools serve</code>
            </th>
            <td>
              {serveStatus(sent)}
              {!isOnline && <small> Last seen {lastSeen}</small>}
            </td>
            <td>
              {box.machine.name}
              {isOnline &&
                (isOutdated(sent.reply.code)
                  ? ", older CLI than this app"
                  : ", same version as this app")}
            </td>
          </tr>
          <tr>
            <th>Home lab connectors</th>
            {isOnline ? (
              <Suspense fallback={<td colSpan={2}>Checking...</td>}>
                <ConnectorsAnswering userId={userId} />
              </Suspense>
            ) : (
              <td colSpan={2}>Can't be reached</td>
            )}
          </tr>
        </tbody>
      </table>
      {isOnline && isOutdated(sent.reply.code) && (
        <p>
          <strong>The home box runs an older CLI than this app.</strong> Calls
          still work, except for tools it doesn't have yet. To update it,
          install the latest release there and restart{" "}
          <code>agent-tools serve</code>.
        </p>
      )}
      {!isOnline && (
        <p>
          <strong>To fix it:</strong> {EXPLANATIONS[sent.problem].message} Until
          then home lab calls fail with this message. Everything else still
          works.
        </p>
      )}
    </>
  );
}
