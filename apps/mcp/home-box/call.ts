import {
  type Connector,
  type HomeBoxAsk,
  readFields,
  type Tool,
  ToolError,
} from "@agent-tools/internal";
import { findHomeBox, markHomeBoxSeen } from "../db/home-box";
import { serveCodeId } from "../settings";
import { toolContext } from "../tool-context";
import { EXPLANATIONS, type Problem } from "./problems";
import { ask } from "./send";

/** After these, nobody knows whether the box had already started. It never got the others, or refused them. */
const UNSURE: readonly Problem[] = ["no-answer", "serve", "stranger"];
const MAY_HAVE_RUN = " It may have run anyway, so check before trying again.";

function fail(problem: Problem, isRead: boolean): never {
  const { code, message } = EXPLANATIONS[problem];
  const isUnsure = UNSURE.includes(problem) && !isRead;
  throw new ToolError(code, message + (isUnsure ? MAY_HAVE_RUN : ""));
}

/** Everything saved for the connector. It travels with the call and isn't kept on the box. */
async function readSaved(connector: Connector, userId: string) {
  const { service, fields } = connector;
  const context = toolContext(userId, connector);
  await readFields(service, fields, context);
  return context.keys.read(userId, service);
}

/** Whether the box was built from other code than this app. Older, since a CLI release follows each deploy. */
export const isOutdated = (code: string) =>
  serveCodeId !== undefined && code !== serveCodeId;

async function run(
  userId: string,
  request: HomeBoxAsk,
  { name, isRead }: { name: string; isRead: boolean },
): Promise<unknown> {
  const box = await findHomeBox(userId);
  if (!box) fail("not-set-up", isRead);
  if (box.machine.revokedAt) fail("revoked", isRead);

  const sent = await ask(box, request);
  if ("problem" in sent) fail(sent.problem, isRead);
  await markHomeBoxSeen(userId);

  const { code, known, result } = sent.reply;
  if (!known) {
    throw new ToolError(
      "home_box_outdated",
      `The home box runs an older agent-tools CLI, without this version of ${name}. Update it and restart agent-tools serve.`,
    );
  }
  if (result.ok) return result.output;
  const hint = isOutdated(code)
    ? " The home box runs an older agent-tools CLI than this app, which may be why."
    : "";
  throw new ToolError(result.error.code, result.error.message + hint);
}

/** Runs a home lab tool on the home box. Bad input and missing keys never leave this app. */
export async function callOnHomeBox(
  userId: string,
  connector: Connector,
  tool: Tool,
  input: unknown,
): Promise<unknown> {
  tool.check(input);
  const { service } = connector;
  const saved = await readSaved(connector, userId);
  const { name, effect } = tool;
  return run(
    userId,
    { kind: "call", userId, service, saved, tool: name, effect, input },
    { name, isRead: effect === "read" },
  );
}

/** Runs a home lab connector's status check on the home box. */
export async function checkOnHomeBox(
  userId: string,
  connector: Connector,
): Promise<unknown> {
  const { service, label } = connector;
  const saved = await readSaved(connector, userId);
  return run(
    userId,
    { kind: "check", userId, service, saved },
    { name: label, isRead: true },
  );
}
