"use server";

import {
  addressFields,
  type Connector,
  foundSchema,
  type Values,
} from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../auth/clerk";
import { wayOf } from "../../../connect/connect";
import {
  changesFor,
  isSecret,
  readForm,
  replaceWith,
  withoutSecrets,
} from "../../../connect/new-settings";
import {
  passwordSignInOf,
  saveSignIn,
  signInWith,
} from "../../../connect/password";
import { settingsOf } from "../../../connect/saved";
import { findSharedKey } from "../../../connect/shared-key";
import { changeFields } from "../../../db/key-store";
import { attempt } from "../../../server/attempt";
import { locate } from "./address";
import { factsOf } from "./answer";
import { connectorIn } from "./connector-in";
import { DRAFT, type Draft, draftPath, pathOf, readDraft } from "./draft";
import { noticePath } from "./notice";
import { nowConnectedPath } from "./now-connected";
import { tryValues } from "./try-values";

/** Goes on with an address, once the service was seen there. */
export async function choose(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service } = connector;
  const typed = String(form.get("address") ?? "");
  const draft = readDraft(userId, service, form.get(DRAFT));
  // From the list that the page just showed, with what its certificate is like.
  const known = draft?.found.find(({ address }) => address === typed);
  if (known) redirect(draftPath(userId, { service, chosen: known }));

  const looked = await attempt(() => locate(userId, connector, typed));
  if (!looked.ok) {
    const { message: text } = looked.error;
    const entered = { address: typed };
    redirect(draftPath(userId, { service, text, tone: "danger", entered }));
  }
  const seen = foundSchema.element.parse(looked.output);
  redirect(
    draftPath(userId, {
      service,
      // To accept a certificate that nobody signed takes a press of its own.
      ...(seen.isTrusted ? { chosen: seen } : { found: [seen] }),
    }),
  );
}

/** The settings that say where the service is. Never from the form, so a key or password can't go where nobody looked. */
function placeOf({ fields }: Connector, chosen: Draft["chosen"]): Values {
  const [address] = addressFields(fields);
  if (!address || !chosen) return {};
  const { address: at, isTrusted } = chosen;
  return { [address]: at, acceptSelfSigned: isTrusted ? "" : "yes" };
}

/** Saves what just worked in place of everything from before, and says what the service answered. */
async function saveAll(
  userId: string,
  connector: Connector,
  values: Values,
  answer: unknown,
) {
  const { service, label } = connector;
  await changeFields(userId, service, () => replaceWith(connector, values));
  const text = `${label} is connected`;
  const facts = factsOf(answer);
  redirect(noticePath(userId, pathOf(service), { text, facts }));
}

/** Services say what to do next in their own words, for somebody who isn't on this page. */
const firstSentenceOf = (message: string) => message.split(/(?<=\.) /)[0];

/** Connects with what the user brought back from the key page, or uses what works without a sign-in, if it works. */
export async function bring(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, fields, keyPage, connection } = connector;
  const chosen = readDraft(userId, service, form.get(DRAFT))?.chosen;
  if (addressFields(fields).length > 0 && !chosen) redirect(pathOf(service));

  const without =
    connection?.kind === "password" ? connection.without?.fields : undefined;
  const names = keyPage?.bringsBack ?? without ?? [];
  const brought = Object.fromEntries(
    Object.entries(readForm(connector, form)).filter(([name]) =>
      names.includes(name),
    ),
  );
  const values = { ...brought, ...placeOf(connector, chosen) };
  const tried = await tryValues(userId, connector, values);
  if (!tried.ok) {
    const { code, message } = tried.error;
    const isRefused =
      code === "unauthorized" && keyPage?.bringsBack.length === 1;
    redirect(
      draftPath(userId, {
        service,
        text: isRefused
          ? `${firstSentenceOf(message)} Copy it again, or make a new one.`
          : message,
        tone: "danger",
        chosen,
        entered: withoutSecrets(connector, brought),
      }),
    );
  }
  await saveAll(userId, connector, values, tried.output);
}

/** Connects with the key of another service on the same device, if it works here too. */
export async function shareKey(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label } = connector;
  const shared = await findSharedKey(userId, connector);
  if (!shared) redirect(pathOf(service));

  const { address, values, isExtra } = shared;
  const tried = await tryValues(userId, connector, values);
  if (!tried.ok) {
    const { code, message } = tried.error;
    const isRefused = code === "unauthorized" && !isExtra;
    const isTrusted = values.acceptSelfSigned !== "yes";
    redirect(
      draftPath(userId, {
        service,
        text: isRefused
          ? `${shared.label}’s key doesn’t work for ${label}. Make one for ${label} instead.`
          : `${isExtra ? "Nothing changed. " : ""}${message}`,
        tone: "danger",
        // Goes on at the page for a new one.
        ...(isRefused && { chosen: { address, isTrusted } }),
        entered: { address },
      }),
    );
  }
  await saveAll(userId, connector, values, tried.output);
}

/** Signs in with what the user typed in. The service gets it once, and only its token is saved. */
export async function signIn(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service } = connector;
  const { asks, code } = passwordSignInOf(connector);
  const draft = readDraft(userId, service, form.get(DRAFT));
  const { chosen, goesOn } = draft ?? {};
  const settings = {
    ...(await settingsOf(userId, connector)),
    ...placeOf(connector, chosen),
  };
  const [address = ""] = addressFields(connector.fields);
  if (!settings[address]) redirect(pathOf(service));

  const fields = goesOn && code ? { code } : asks;
  const entered = Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      const typed = String(form.get(name) ?? "");
      // Phones like to add a space after a word. In a password it may be meant.
      return [name, isSecret(field) ? typed : typed.trim()];
    }),
  );
  let path = "";
  const signedIn = await attempt(async () => {
    const answer = await signInWith(userId, connector, settings, {
      ...goesOn,
      ...entered,
    });
    if ("goesOn" in answer) {
      path = draftPath(userId, { service, chosen, goesOn: answer.goesOn });
      return;
    }
    await saveSignIn(userId, connector, settings, answer);
    path = await nowConnectedPath(userId, connector);
  });
  if (!signedIn.ok) {
    const { message: text } = signedIn.error;
    // A code works only once, so there's no use in showing it again.
    const again = Object.entries(entered).filter(
      ([name]) => name !== "code" && !isSecret(fields[name]),
    );
    path = draftPath(userId, {
      service,
      text,
      tone: "danger",
      chosen,
      goesOn,
      entered: Object.fromEntries(again),
    });
  }
  redirect(path);
}

/** Goes to the page of a service at home where the user approves it, at the address that was checked. */
export async function allow(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label } = connector;
  const way = wayOf(connector);
  if (!way) throw new Error(`${label} has no page to approve it on.`);
  const chosen = readDraft(userId, service, form.get(DRAFT))?.chosen;
  if (!chosen) redirect(pathOf(service));

  const place = placeOf(connector, chosen);
  await changeFields(userId, service, (saved) =>
    changesFor(connector, saved, place, true),
  );
  const page = await attempt(() => way.start(userId, connector));
  if (!page.ok) {
    const { message: text } = page.error;
    redirect(draftPath(userId, { service, text, tone: "danger", chosen }));
  }
  redirect(String(page.output));
}
