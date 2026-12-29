import { type HomeBoxAsk, ToolError } from "@agent-tools/internal";
import { findHomeBox, type HomeBox } from "../db/home-box";
import { serveCodeId } from "../server/settings";
import { EXPLANATIONS, type Problem, UPGRADE_BOX } from "./problems";
import { ask } from "./send";

/** After these, nobody knows whether the box had already started. It never got the others, or refused them. */
const UNSURE: readonly Problem[] = ["no-answer", "serve", "stranger"];
const MAY_HAVE_RUN = " It may have run anyway, so check before trying again.";

function fail(problem: Problem, isRead: boolean): never {
  const { code, message } = EXPLANATIONS[problem];
  const isUnsure = UNSURE.includes(problem) && !isRead;
  throw new ToolError(code, message + (isUnsure ? MAY_HAVE_RUN : ""));
}

/** Whether the box was built from other code than this app. Older, since a CLI release follows each deploy. */
export const isOutdated = (code: string) =>
  serveCodeId !== undefined && code !== serveCodeId;

/** How to reach the home box. Throws when there's none to reach. */
export async function openHomeBox(userId: string): Promise<HomeBox> {
  const box = await findHomeBox(userId, "call");
  if (!box) fail("not-set-up", true);
  if (box.machine.revokedAt) fail("revoked", true);
  return box;
}

/** Sends one request and returns what came of it. Doesn't use the database. */
export async function askHomeBox(
  box: HomeBox,
  request: HomeBoxAsk,
  { name, isRead }: { name: string; isRead: boolean },
): Promise<{ output(): unknown }> {
  const sent = await ask(box, request);
  if ("problem" in sent) fail(sent.problem, isRead);
  const { code, known, result } = sent.reply;
  return {
    /** Throws what the box threw. */
    output() {
      if (!known) {
        throw new ToolError(
          "home_box_outdated",
          `The machine at home runs an older agent-tools CLI, without this version of ${name}. To update it, run this there: ${UPGRADE_BOX}`,
        );
      }
      if (result.ok) return result.output;
      const { error } = result;
      const isFailure = error.code !== "confirmation_required";
      const hint =
        isFailure && isOutdated(code)
          ? " The machine at home runs an older agent-tools CLI than this app, which may be why."
          : "";
      throw new ToolError(error.code, error.message + hint, {
        preview: error.preview,
      });
    },
  };
}
