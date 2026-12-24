import { ZERO_TRUST } from "@agent-tools/cloudflare/home-box";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../../auth/clerk";
import { finishRun } from "../../../../../home-box/setup/run";
import { attempt } from "../../../../../server/attempt";
import { noticePath } from "../../../connectors/notice";

/** What Vercel allows on every plan. The run gives up well before that: see run.ts. */
export const maxDuration = 300;

/** Where Cloudflare sends the browser back to. Makes everything, once, and only for whoever started it here. */
export async function GET(request: Request): Promise<Response> {
  const userId = await requireOwner();
  const answer = new URL(request.url).searchParams;
  const result = await attempt(() => finishRun(userId, answer));
  redirect(
    noticePath(
      userId,
      "/home-connection",
      result.ok
        ? { text: String(result.output) }
        : {
            text: result.error.message,
            tone: "danger",
            ...(result.error.message.includes(ZERO_TRUST) && {
              link: ZERO_TRUST,
            }),
          },
    ),
  );
}
