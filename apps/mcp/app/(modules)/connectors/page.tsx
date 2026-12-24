import type { Connector } from "@agent-tools/internal";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { attempt } from "../../../attempt";
import { requireOwner } from "../../../auth/clerk";
import { wayOf } from "../../../connect/connect";
import { pickUpConnection } from "../../../connect/installed";
import { hasServerApp } from "../../../connect/saved";
import type { Way } from "../../../connect/way";
import { listConnections } from "../../../db/connections";
import { listSavedFields, neonKeyStore } from "../../../db/key-store";
import { canFind } from "../../../home-box/find";
import { offeredConnectors } from "../../../offered";
import { PLACES } from "../../../services/places";
import { ServiceTile } from "../../../services/service-tile";
import { PlainPage } from "../../plain-page";
import { ConnectedApp } from "./connected-app";
import { connectorIn } from "./connector-in";
import { readDraft } from "./draft";
import { Find } from "./find";
import { ConnectorForm } from "./form";
import { noticePath, readNotice } from "./notice";
import { Status } from "./status";

function connectable(form: FormData): { connector: Connector; way: Way } {
  const connector = connectorIn(form);
  const way = wayOf(connector);
  if (!way) throw new Error(`${connector.label} has no Connect button.`);
  return { connector, way };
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

export const metadata = { title: "Connectors" };

export default async function Connectors({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const search = await searchParams;
  const notice = readNotice(userId, search.notice);
  const anyDraft = readDraft(userId, search.draft);
  const offered = await offeredConnectors(userId);
  await Promise.all(offered.map((each) => pickUpConnection(userId, each)));
  const [saved, connected] = await Promise.all([
    listSavedFields(userId),
    listConnections(userId),
  ]);
  const rows = await Promise.all(
    offered.map(async (connector) => ({
      connector,
      draft: anyDraft?.service === connector.service ? anyDraft : undefined,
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
      .map(({ connector, settings, savedAt, draft }) => (
        <section key={connector.service} id={connector.service}>
          <h3>
            <ServiceTile service={connector.service} />
            {connector.label}
          </h3>
          {draft && <p role="status">{draft.text}</p>}
          {connector.connection ? (
            <>
              <ConnectedApp
                connector={connector}
                connection={connector.connection}
                userId={userId}
                canConnect={hasServerApp(connector)}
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
                <details
                  open={isSettingMissing(connector, savedAt) || Boolean(draft)}
                >
                  <summary>Settings</summary>
                  {canFind(connector) && (
                    <Find
                      connector={connector}
                      settings={settings}
                      draft={draft}
                    />
                  )}
                  <ConnectorForm
                    connector={connector}
                    settings={settings}
                    savedAt={savedAt}
                    draft={draft}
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
              {canFind(connector) && (
                <Find connector={connector} settings={settings} draft={draft} />
              )}
              <ConnectorForm
                connector={connector}
                settings={settings}
                savedAt={savedAt}
                draft={draft}
              />
            </>
          )}
        </section>
      ));
  return (
    <PlainPage title="Connectors">
      {notice && (
        <p role="status">
          {notice.text}
          {notice.link && <a href={notice.link}> {notice.link}</a>}
        </p>
      )}
      <h2>{PLACES.hosted}</h2>
      {sections(false)}
      <h2>{PLACES["home-box"]}</h2>
      <p>
        Devices and servers in your home. They need your{" "}
        <Link href="/home-box">Home Connection</Link>, which has to be online.
      </p>
      {sections(true)}
    </PlainPage>
  );
}
