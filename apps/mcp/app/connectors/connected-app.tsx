import type { Connection, Connector } from "@agent-tools/internal";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { Status } from "./status";

interface Props {
  connector: Connector;
  connection: Connection;
  userId: string;
  /** Whether the owner added the server's app for this service. */
  hasApp: boolean;
  isConnected: boolean;
  /** Whether a key from before the button is saved, which works until then. */
  hasOldKey: boolean;
  connect(form: FormData): Promise<void>;
  disconnect(form: FormData): Promise<void>;
}

/** For services that one button connects: what's connected, and Connect or Disconnect. */
export function ConnectedApp(props: Props) {
  const { connector, connection, userId, hasApp, isConnected } = props;
  const { service, label } = connector;
  const connectForm = (text: string) => (
    <form action={props.connect}>
      <input type="hidden" name="service" value={service} />
      <button type="submit">{`${text} ${label}`}</button>
    </form>
  );
  const status = (fix?: ReactNode) => (
    <Suspense fallback={<p>Checking...</p>}>
      <Status connector={connector} userId={userId} fix={fix} />
    </Suspense>
  );
  const oldKey = !isConnected && props.hasOldKey && (
    <>
      {status()}
      <p>This uses the key you saved before, until you connect.</p>
    </>
  );
  if (!hasApp) {
    return (
      <>
        {oldKey}
        <p>
          This server has no {label} app yet. The owner adds it on{" "}
          <Link href={`/server-setup#${service}`}>Server setup</Link>.
        </p>
      </>
    );
  }
  if (!isConnected) {
    return (
      <>
        {oldKey || <p>Not connected.</p>}
        {connectForm("Connect")}
      </>
    );
  }
  return (
    <>
      {status(connectForm("Reconnect"))}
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
