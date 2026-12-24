"use server";

import { addressFields, foundSchema } from "@agent-tools/internal";
import { redirect } from "next/navigation";
import { attempt } from "../../../attempt";
import { requireOwner } from "../../../auth/clerk";
import {
  readForm,
  replaceWith,
  withoutSecrets,
} from "../../../connect/new-settings";
import { changeFields } from "../../../db/key-store";
import { locate } from "./address";
import { factsOf } from "./answer";
import { connectorIn } from "./connector-in";
import { DRAFT, draftPath, pathOf, readDraft } from "./draft";
import { noticePath } from "./notice";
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

/** Connects with what the user brought back from the key page, if it works. */
export async function bring(form: FormData) {
  const userId = await requireOwner();
  const connector = connectorIn(form);
  const { service, label, fields, keyPage } = connector;
  const [address] = addressFields(fields);
  const chosen = readDraft(userId, service, form.get(DRAFT))?.chosen;
  if (address && !chosen) redirect(pathOf(service));

  const brought = Object.fromEntries(
    Object.entries(readForm(connector, form)).filter(([name]) =>
      keyPage?.bringsBack.includes(name),
    ),
  );
  const values = {
    ...brought,
    // Never from the form, so a key can't go where nobody looked.
    ...(address && chosen && { [address]: chosen.address }),
    ...(chosen && !chosen.isTrusted && { acceptSelfSigned: "yes" }),
  };
  const tried = await tryValues(userId, connector, values);
  if (!tried.ok) {
    const { code, message } = tried.error;
    const isRefused =
      code === "unauthorized" && keyPage?.bringsBack.length === 1;
    redirect(
      draftPath(userId, {
        service,
        text: isRefused
          ? `${message} Copy it again, or make a new one.`
          : message,
        tone: "danger",
        chosen,
        entered: withoutSecrets(connector, brought),
      }),
    );
  }
  await changeFields(userId, service, () => replaceWith(connector, values));
  redirect(
    noticePath(userId, pathOf(service), {
      text: `${label} is connected`,
      facts: factsOf(tried.output),
    }),
  );
}
