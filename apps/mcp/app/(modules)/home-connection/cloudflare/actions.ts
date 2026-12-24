"use server";

import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { startRun } from "../../../../home-box/setup/run";
import { attempt } from "../../../../server/attempt";
import { noticePath } from "../../connectors/notice";

/** Goes to Cloudflare's sign-in, for exactly the plan that was shown. */
export async function start(form: FormData) {
  const userId = await requireOwner();
  const result = await attempt(() => startRun(userId, form.get("plan")));
  redirect(
    result.ok
      ? String(result.output)
      : noticePath(userId, "/home-connection", {
          text: result.error.message,
          tone: "danger",
        }),
  );
}
