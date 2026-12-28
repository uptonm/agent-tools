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
    token: form.get("token"),
  }).catch(() => false);
  redirect(
    noticePath(
      userId,
      "/connectors/github",
      saved === true
        ? { text: "Personal token saved. Agent permissions are unchanged." }
        : {
            tone: "danger",
            text: `Token not saved. ${typeof saved === "string" ? saved : "Check the GitHub connection and classic token."}`,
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
