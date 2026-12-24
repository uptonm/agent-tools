import type { Connection, Connector } from "@agent-tools/internal";
import Link from "next/link";
import { Suspense } from "react";
import { Status } from "./status";

interface Props {
  connector: Connector;
  connection: Connection;
  userId: string;
  /** Whether the owner added the server's app for this service. */
  hasApp: boolean;
  isConnected: boolean;
  connect(form: FormData): Promise<void>;
  disconnect(form: FormData): Promise<void>;
}

/** For services that one button connects: what's connected, and Connect or Disconnect. */
export function ConnectedApp(props: Props) {
  const { connector, connection, userId, hasApp, isConnected } = props;
  const { service, label } = connector;
  if (!hasApp) {
    return (
      <p>
        This server has no {label} app yet. The owner adds it on{" "}
        <Link href={`/server-setup#${service}`}>Server setup</Link>.
      </p>
    );
  }
  const connectForm = (text: string) => (
    <form action={props.connect}>
      <input type="hidden" name="service" value={service} />
      <button type="submit">{`${text} ${label}`}</button>
    </form>
  );
  if (!isConnected) {
    return (
      <>
        <p>Not connected.</p>
        {connectForm("Connect")}
      </>
    );
  }
  return (
    <>
      <Suspense fallback={<p>Checking...</p>}>
        <Status
          connector={connector}
          userId={userId}
          fix={connectForm("Reconnect")}
        />
      </Suspense>
      <form action={props.disconnect}>
        <input type="hidden" name="service" value={service} />
        <button type="submit">{`Disconnect ${label}`}</button>
        {connection.kind === "installed" && (
          <small>
            {" "}
            Only forgets it here.{" "}
            <a href={connection.managePage}>Change or remove it on {label} ↗</a>
          </small>
        )}
      </form>
    </>
  );
}
