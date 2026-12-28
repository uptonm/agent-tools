"use server";

import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { changePersonalToken } from "../../../../db/github-personal";
import { noticePath } from "../notice";

export async function savePersonal(
  version: string | undefined,
  form: FormData,
) {
  const userId = await requireOwner();
  const saved = await changePersonalToken(userId, version, {
    name: form.get("name"),
    token: form.get("token"),
    expiry: form.get("expiry") || null,
  }).catch(() => false);
  redirect(
    noticePath(
      userId,
      "/connectors/github",
      saved
        ? { text: "Personal token saved. Agent permissions are unchanged." }
        : {
            tone: "danger",
            text: "Token not saved. Check the current connection, token name and classic token. If you entered an expiry date, it must be within the next 30 days.",
          },
    ),
  );
}

export async function disconnectPersonal(version: string) {
  const userId = await requireOwner();
  const removed = await changePersonalToken(userId, version).catch(() => false);
  redirect(
    noticePath(
      userId,
      "/connectors/github",
      removed
        ? {
            text: "Personal token disconnected here. Revoke it separately in GitHub Settings under Developer settings → Personal access tokens → Tokens (classic).",
          }
        : {
            tone: "danger",
            text: "Could not disconnect the personal token. Check the current connection and try again.",
          },
    ),
  );
}
