import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { attempt } from "../../attempt";
import { requireOwner } from "../../auth/clerk";
import { findConnector } from "../../check-connector";
import { wayOf } from "../../connect/connect";
import { pickUpConnection } from "../../connect/installed";
import type { Way } from "../../connect/way";
import { listConnections } from "../../db/connections";
import {
  listSavedFields,
  neonKeyStore,
  removeField,
  saveField,
} from "../../db/key-store";
import { listServerApps } from "../../db/server-apps";
import { ConnectedApp } from "./connected-app";
import { ConnectorForm } from "./form";
import { noticePath, readNotice } from "./notice";
import { SignIn } from "./sign-in";
import { Status } from "./status";

function connectorIn(form: FormData): Connector {
  const connector = findConnector(form.get("service"));
  if (!connector) throw new Error("No such connector.");
  return connector;
}

function connectable(form: FormData): { connector: Connector; way: Way } {
  const connector = connectorIn(form);
  const way = wayOf(connector);
  if (!way) throw new Error(`${connector.label} has no Connect button.`);
  return { connector, way };
}

async function save(form: FormData) {
  "use server";
  const userId = await requireOwner();
  const { service, fields, signIn } = connectorIn(form);
  for (const [key, { kind }] of Object.entries(fields)) {
    if (key === signIn?.field) continue;
    // A form may show only some of the fields.
    if (!form.has(key)) continue;
    const value = String(form.get(key) ?? "").trim();
    if (value) await saveField(userId, service, key, value);
    // The page never shows a secret, so an empty one means "keep it".
    else if (kind !== "secret") await removeField(userId, service, key);
  }
  revalidatePath("/connectors");
}

async function connect(form: FormData) {
  "use server";
  const userId = await requireOwner();
  const { connector, way } = connectable(form);
  const page = await attempt(() => way.start(userId, connector));
  if (!page.ok) redirect(noticePath(userId, page.error.message));
  if (page.output) redirect(String(page.output));
  redirect(noticePath(userId, `${connector.label} is connected.`));
}

async function disconnect(form: FormData) {
  "use server";
  const userId = await requireOwner();
  const { connector, way } = connectable(form);
  let path = "";
  const ended = await attempt(async () => {
    const { text, link } = await way.disconnect(userId, connector);
    path = noticePath(userId, text, link);
  });
  if (!ended.ok) {
    path = noticePath(userId, `Still connected. ${ended.error.message}`);
  }
  redirect(path);
}

/** Whether something has to be typed in before the Connect button can work. */
const isSettingMissing = (
  { fields }: Connector,
  savedAt: ReadonlyMap<string, Date>,
) =>
  Object.entries(fields).some(
    ([key, { required }]) => required && !savedAt.has(key),
  );

/** The settings to show. Secrets stay on the server. */
async function readSettings(userId: string, { service, fields }: Connector) {
  // Unreadable values must not hide the form that replaces them.
  const values = await neonKeyStore.read(userId, service).catch((error) => {
    console.error(error);
    return {};
  });
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => fields[key]?.kind !== "secret"),
  );
}

export default async function Connectors({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const search = await searchParams;
  const notice = readNotice(userId, search.notice);
  await Promise.all(connectors.map((each) => pickUpConnection(userId, each)));
  const [saved, connected, apps] = await Promise.all([
    listSavedFields(userId),
    listConnections(userId),
    listServerApps(),
  ]);
  const rows = await Promise.all(
    connectors.map(async (connector) => ({
      connector,
      settings: await readSettings(userId, connector),
      savedAt: new Map(
        saved
          .filter(({ service }) => service === connector.service)
          .map(({ field, updatedAt }) => [field, updatedAt]),
      ),
    })),
  );
  const sections = (isHomeLab: boolean) =>
    rows
      .filter(
        ({ connector }) => (connector.runsOn === "home-box") === isHomeLab,
      )
      .map(({ connector, settings, savedAt }) => (
        <section key={connector.service}>
          <h3>{connector.label}</h3>
          {connector.connection ? (
            <>
              <ConnectedApp
                connector={connector}
                connection={connector.connection}
                userId={userId}
                hasApp={
                  !connector.connection.app || apps.has(connector.service)
                }
                isConnected={connected.has(connector.service)}
                hasOldKey={
                  connector.connection.oldFields?.every((field) =>
                    savedAt.has(field),
                  ) ?? false
                }
                connect={connect}
                disconnect={disconnect}
              />
              {Object.keys(connector.fields).length > 0 && (
                <details open={isSettingMissing(connector, savedAt)}>
                  <summary>Settings</summary>
                  <ConnectorForm
                    connector={connector}
                    settings={settings}
                    savedAt={savedAt}
                    save={save}
                  />
                </details>
              )}
            </>
          ) : (
            <>
              {savedAt.size > 0 && (
                <Suspense fallback={<p>Checking...</p>}>
                  <Status connector={connector} userId={userId} />
                </Suspense>
              )}
              <SignIn
                connector={connector}
                savedAt={savedAt}
                connect={connect}
                disconnect={disconnect}
              />
              <ConnectorForm
                connector={connector}
                settings={settings}
                savedAt={savedAt}
                save={save}
              />
            </>
          )}
        </section>
      ));
  return (
    <>
      <h1>Connectors</h1>
      {notice && (
        <p role="status">
          {notice.text}
          {notice.link && <a href={notice.link}> {notice.link}</a>}
        </p>
      )}
      <h2>Cloud</h2>
      {sections(false)}
      <h2>Home lab</h2>
      <p>
        These go through the <Link href="/home-box">home box</Link>, which has
        to be online.
      </p>
      {sections(true)}
    </>
  );
}
