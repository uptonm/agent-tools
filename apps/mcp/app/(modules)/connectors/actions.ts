"use server";

import type { Connector } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../auth/clerk";
import { wayOf } from "../../../connect/connect";
import {
  changesFor,
  readForm,
  replaceWith,
  SecretsLeftBehind,
  withoutSecrets,
} from "../../../connect/new-settings";
import { forgetSignIn } from "../../../connect/password";
import { inspect } from "../../../connectors/inspection";
import { listConnections } from "../../../db/connections";
import { changeFields } from "../../../db/key-store";
import { canFind, findOnHomeBox } from "../../../home-box/find";
import { attempt } from "../../../server/attempt";
import { note } from "../../../server/note";
import { withdrawEmpty } from "../../../suggestions/withdraw";
import { connectorIn } from "./connector-in";
import { draftPath, pathOf, TRUSTED } from "./draft";
import { noticePath } from "./notice";
import { tryValues } from "./try-values";

/** Connects with what was entered, if anything, and goes to the service's own page when it has one. */
export async function connect(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label } = connector;
  const way = wayOf(connector);
  if (!way) return tryAndSave(userId, connector, form);
  const entered = readForm(connector, form);
  if (Object.keys(entered).length > 0) {
    await saveEntered(userId, connector, form);
  }
  const path = pathOf(service);
  const page = await attempt(() => way.start(userId, connector));
  if (!page.ok) {
    redirect(
      noticePath(userId, path, { text: page.error.message, tone: "danger" }),
    );
  }
  if (page.output) redirect(String(page.output));
  redirect(noticePath(userId, path, { text: `${label} is connected.` }));
}

/** Only starts the scoped repair that the owner saw on the connector page. */
export async function reauthorize(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const path = pathOf(connector.service);
  const connectedAt = (await listConnections(userId)).get(connector.service);
  const { permissions } = await inspect(connector, userId);
  const repair = permissions?.oauthRepair;
  const way = connector.connection?.kind === "oauth" && wayOf(connector);
  if (
    !way ||
    !connectedAt ||
    !repair?.scopes.length ||
    repair.scopes.join(" ") !== form.get("scopes")
  ) {
    redirect(
      noticePath(userId, path, {
        text: "The permissions changed. Review the current permissions before reauthorizing.",
        tone: "danger",
      }),
    );
  }
  const page = await attempt(() =>
    way.start(userId, connector, { ...repair, connectedAt: +connectedAt }),
  );
  if (page.ok && page.output) redirect(String(page.output));
  redirect(
    noticePath(userId, path, {
      text: page.ok
        ? "The service did not return a sign-in page."
        : page.error.message,
      tone: "danger",
    }),
  );
}

/** Asks the service whether what was entered works, and saves it all only then. */
async function tryAndSave(
  userId: string,
  connector: Connector,
  form: FormData,
) {
  const { service, label } = connector;
  const entered = readForm(connector, form);
  const tried = await tryValues(userId, connector, entered);
  if (!tried.ok) {
    redirect(
      draftPath(userId, {
        service,
        text: `Not connected. ${tried.error.message}`,
        tone: "danger",
        entered: withoutSecrets(connector, entered),
        trusted: trustedIn(form),
      }),
    );
  }
  await changeFields(userId, service, () => replaceWith(connector, entered));
  const text = `${label} is connected.`;
  redirect(noticePath(userId, pathOf(service), { text }));
}

/** The address that a search found with a certificate somebody vouches for. */
const trustedIn = (form: FormData) => String(form.get(TRUSTED) ?? "");

/** Ends the connection. What was entered for a service without a Connect page is forgotten. */
export async function disconnect(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label } = connector;
  const path = pathOf(service);
  const way = wayOf(connector);
  if (!way) {
    await (connector.connection?.kind === "password"
      ? forgetSignIn(userId, connector)
      : changeFields(userId, service, () => replaceWith(connector, {})));
    const text = `${label} is disconnected. What you entered for it is forgotten.`;
    redirect(noticePath(userId, path, { text }));
  }
  let next = "";
  const ended = await attempt(async () => {
    const { empty = [], ...notice } = await way.disconnect(userId, connector);
    // It's disconnected, whatever happens to these.
    await note("what ended with a connection", () => withdrawEmpty(empty));
    next = noticePath(userId, path, notice);
  });
  if (!ended.ok) {
    const text = `Still connected. ${ended.error.message}`;
    next = noticePath(userId, path, { text, tone: "danger" });
  }
  redirect(next);
}

/** Saves what the user entered for a connector, all of it or nothing. */
export async function save(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  await saveEntered(userId, connector, form);
  redirect(draftPath(userId, { service: connector.service, text: "Saved." }));
}

async function saveEntered(
  userId: string,
  connector: Connector,
  form: FormData,
) {
  const { service, label, fields, connection } = connector;
  const entered = readForm(connector, form);
  if (service === "clerk" && entered.developmentKey)
    return tryAndSave(userId, connector, form);
  const mayForget = form.has("forget");
  try {
    await changeFields(userId, service, (saved) =>
      changesFor(connector, saved, entered, mayForget),
    );
  } catch (error) {
    if (!(error instanceof SecretsLeftBehind)) throw error;
    // An old key isn't on the form any more, so it can only be forgotten.
    const isOld = error.names.some((name) => !fields[name]);
    const wayOut = isOld
      ? "Turn on the switch below to have it forgotten, then connect."
      : "Enter it again, or turn on the switch below to have it forgotten.";
    const old = connection?.kind === "password" ? "password" : "old key";
    const names = error.names.map((name) => fields[name]?.label ?? old);
    const what = [...new Set(names)].join(" and ");
    redirect(
      draftPath(userId, {
        service,
        text: `Not saved. This is another address, and the ${what} you saved for ${label} would go there. ${wayOut}`,
        tone: "danger",
        entered: withoutSecrets(connector, entered),
        mayForget: true,
        trusted: trustedIn(form),
      }),
    );
  }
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
    path = draftPath(userId, { service, text, tone: "info", found });
  });
  if (!searched.ok) {
    const text = searched.error.message;
    path = draftPath(userId, { service, text, tone: "danger" });
  }
  redirect(path);
}
