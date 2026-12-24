"use server";

import { addressFields, type Connector } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { attempt } from "../../../attempt";
import { requireOwner } from "../../../auth/clerk";
import {
  changesFor,
  readForm,
  replaceWith,
  SecretsLeftBehind,
  withoutSecrets,
} from "../../../connect/new-settings";
import { changeFields } from "../../../db/key-store";
import { checkOnHomeBox } from "../../../home-box/call";
import { canFind, findOnHomeBox } from "../../../home-box/find";
import { connectorIn } from "./connector-in";
import { draftPath } from "./draft";

/** Saves what the user entered for a connector, all of it or nothing. */
export async function save(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label, fields } = connector;
  const entered = readForm(connector, form);
  const mayForget = form.has("forget");
  try {
    await changeFields(userId, service, (saved) =>
      changesFor(connector, saved, entered, mayForget),
    );
  } catch (error) {
    if (!(error instanceof SecretsLeftBehind)) throw error;
    const names = error.names.map((name) => fields[name]?.label);
    // An old key isn't on the form any more, so it can only be forgotten.
    const wayOut = names.includes(undefined)
      ? "Tick the box below to have it forgotten, then connect."
      : "Enter it again, or tick the box below to have it forgotten.";
    const what = names.map((name) => name ?? "old key").join(" and ");
    redirect(
      draftPath(userId, {
        service,
        text: `Not saved. This is another address, and the ${what} you saved for ${label} would go there. ${wayOut}`,
        entered: withoutSecrets(connector, entered),
        mayForget: true,
      }),
    );
  }
  redirect(draftPath(userId, { service, text: "Saved." }));
}

function findable(form: FormData): Connector {
  const connector = connectorIn(form);
  if (canFind(connector)) return connector;
  throw new Error(`The machine at home can't look for ${connector.label}.`);
}

/** Has the home box look for a service. Nothing else starts a search. */
export async function search(form: FormData) {
  const userId = await requireOwner();
  const connector = findable(form);
  const { service, label } = connector;
  let path = "";
  const searched = await attempt(async () => {
    const found = await findOnHomeBox(userId, connector);
    const text =
      found.length > 0
        ? "Check that the address is yours before you use it."
        : `${label} wasn't found on the network of the machine at home. It may be on another one, or use another port. Type its address in instead.`;
    path = draftPath(userId, { service, text, found });
  });
  if (!searched.ok) {
    path = draftPath(userId, { service, text: searched.error.message });
  }
  redirect(path);
}

/** Tries an address with what the user entered for it, and saves it all only when that works. */
export async function signInAt(form: FormData) {
  const userId = await requireOwner();
  const connector = findable(form);
  const { service, label } = connector;
  if (connector.connection) throw new Error(`${label} has a Connect button.`);
  const entered = readForm(connector, form);
  const values = Object.fromEntries(
    Object.entries(entered).filter(([, value]) => value),
  );
  const tried = await attempt(() => checkOnHomeBox(userId, connector, values));
  if (!tried.ok) {
    const [addressField = ""] = addressFields(connector.fields);
    const { [addressField]: address = "" } = entered;
    // The form only asks about the certificate when it's self-signed.
    const isTrusted = !("acceptSelfSigned" in entered);
    redirect(
      draftPath(userId, {
        service,
        text: `Not saved. ${tried.error.message}`,
        found: URL.canParse(address) ? [{ address, isTrusted }] : [],
        entered: withoutSecrets(connector, entered),
      }),
    );
  }
  await changeFields(userId, service, () => replaceWith(connector, entered));
  redirect(draftPath(userId, { service, text: `${label} works. Saved.` }));
}
