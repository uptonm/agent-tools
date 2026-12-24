import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { Suspense } from "react";
import { requireOwner } from "../../auth/clerk";
import {
  listSavedFields,
  neonKeyStore,
  removeField,
  saveField,
} from "../../db/key-store";
import { ConnectorForm } from "./form";
import { Status } from "./status";

async function save(form: FormData) {
  "use server";
  const userId = await requireOwner();
  const connector = connectors.find(
    ({ service }) => service === form.get("service"),
  );
  if (!connector) throw new Error("No such connector.");
  const { service, fields } = connector;
  for (const [key, { kind }] of Object.entries(fields)) {
    const value = String(form.get(key) ?? "").trim();
    if (value) await saveField(userId, service, key, value);
    // The page never shows a secret, so an empty one means "keep it".
    else if (kind === "setting") await removeField(userId, service, key);
  }
  revalidatePath("/connectors");
}

/** The settings to show. Secrets stay on the server. */
async function readSettings(userId: string, { service, fields }: Connector) {
  // Unreadable values must not hide the form that replaces them.
  const values = await neonKeyStore.read(userId, service).catch((error) => {
    console.error(error);
    return {};
  });
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => fields[key]?.kind === "setting"),
  );
}

export default async function Connectors() {
  const userId = await requireOwner();
  const saved = await listSavedFields(userId);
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
  return (
    <>
      <h1>Connectors</h1>
      {rows.map(({ connector, settings, savedAt }) => (
        <section key={connector.service}>
          <h2>{connector.label}</h2>
          {savedAt.size > 0 && (
            <Suspense fallback={<p>Checking...</p>}>
              <Status connector={connector} userId={userId} />
            </Suspense>
          )}
          <ConnectorForm
            connector={connector}
            settings={settings}
            savedAt={savedAt}
            save={save}
          />
        </section>
      ))}
    </>
  );
}
