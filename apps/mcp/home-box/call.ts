import {
  type Connector,
  type HomeBoxAsk,
  readFields,
  type Tool,
  type Values,
} from "@agent-tools/internal";
import { markHomeBoxSeen } from "../db/home-box";
import { note } from "../note";
import { toolContext } from "../tool-context";
import { askHomeBox, openHomeBox } from "./request";

/** Everything saved for the connector. It travels with the call and isn't kept on the box. */
async function readSaved(connector: Connector, userId: string) {
  const { service, fields } = connector;
  const context = toolContext(userId, connector);
  await readFields(service, fields, context);
  return context.keys.read(userId, service);
}

export async function runOnHomeBox(
  userId: string,
  request: HomeBoxAsk,
  about: { name: string; isRead: boolean },
): Promise<unknown> {
  const answer = await askHomeBox(await openHomeBox(userId), request, about);
  await note("when Home Connection last answered", () =>
    markHomeBoxSeen(userId),
  );
  return answer.output();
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
  return runOnHomeBox(
    userId,
    { kind: "call", userId, service, saved, tool: name, effect, input },
    { name, isRead: effect === "read" },
  );
}

/** Runs a home lab connector's status check on the home box, with `values` in place of what is saved. */
export async function checkOnHomeBox(
  userId: string,
  connector: Connector,
  values?: Values,
): Promise<unknown> {
  const { service, label } = connector;
  const saved = values ?? (await readSaved(connector, userId));
  return runOnHomeBox(
    userId,
    { kind: "check", userId, service, saved },
    { name: label, isRead: true },
  );
}
