import { connectors } from "@agent-tools/catalog";
import type { Connector, ServerApp } from "@agent-tools/internal";
import Link from "next/link";
import { requireOwner } from "../../auth/clerk";
import { appAddress, callbackOf } from "../../connect/pending";
import { listServerApps } from "../../db/server-apps";
import { AppForm } from "./app-form";
import { CreateAppForm } from "./create-app-form";

/** What identifies this server to each service. Only the owner gets here. */
export default async function ServerSetup() {
  const userId = await requireOwner();
  const [apps, home] = await Promise.all([listServerApps(), appAddress()]);
  return (
    <>
      <h1>Server setup</h1>
      <p>
        What identifies this server to each service, once for everyone who uses
        it. It's encrypted, and never shown again once saved. Accounts are
        connected on the <Link href="/connectors">Connectors</Link> page.
      </p>
      {connectors.map(
        (connector) =>
          connector.connection?.app && (
            <section key={connector.service} id={connector.service}>
              <h2>{connector.label}</h2>
              <ServiceApp
                connector={connector}
                app={connector.connection.app}
                callback={
                  connector.connection.kind === "oauth"
                    ? callbackOf(home, connector.service)
                    : undefined
                }
                userId={userId}
                savedAt={apps.get(connector.service)}
              />
            </section>
          ),
      )}
    </>
  );
}

function ServiceApp(props: {
  connector: Connector;
  app: ServerApp;
  /** Set when the service wants to know it before anyone can sign in. */
  callback: string | undefined;
  userId: string;
  savedAt: Date | undefined;
}) {
  const { connector, app, callback, userId, savedAt } = props;
  const { service, label } = connector;
  const { fields, creation } = app;
  const choices = (
    <>
      {creation && (
        <>
          <h3>Create a new app</h3>
          <p>{label} shows it to you first, then sends you back here.</p>
          <CreateAppForm
            service={service}
            label={label}
            creation={creation}
            userId={userId}
          />
          <h3>Or use one you already have</h3>
        </>
      )}
      {callback && (
        <p>
          Give {label} this redirect address: <code>{callback}</code>
        </p>
      )}
      <AppForm service={service} fields={fields} isSaved={!!savedAt} />
    </>
  );
  if (!savedAt) return choices;
  return (
    <>
      <p>Set up. Saved {savedAt.toISOString()}.</p>
      <details>
        <summary>Replace the app or its key</summary>
        {choices}
      </details>
    </>
  );
}
