import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import {
  type Connector,
  type HomeBoxAsk,
  readFields,
  setHomeApiTransport,
  type Tool,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { ownHosts } from "../calls/own-hosts";
import { toolContext } from "../calls/tool-context";
import { markHomeBoxSeen } from "../db/home-box";
import { note } from "../server/note";
import { askHomeBox, openHomeBox } from "./request";

/** The host names that this app needs, for a tool that could break one. Without them, such a tool refuses. */
const ownHostsFor = async (userId: string, { effect }: Tool) =>
  effect === "read" ? undefined : ownHosts(userId).catch(() => undefined);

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

/**
 * Throws what the tool would refuse anyway, so that it never leaves this app.
 * Returns whether the call is confirmed. One that isn't goes on only when the
 * box has a preview to add to its refusal.
 */
function checkInput(tool: Tool, input: unknown): boolean {
  try {
    tool.check(input);
    return true;
  } catch (error) {
    const isOnlyUnconfirmed =
      error instanceof ToolError && error.code === "confirmation_required";
    if (isOnlyUnconfirmed && tool.hasPreview) return false;
    throw error;
  }
}

/** Runs a home lab tool on the home box. Bad input and missing keys never leave this app. */
export async function callOnHomeBox(
  userId: string,
  connector: Connector,
  tool: Tool,
  input: unknown,
): Promise<unknown> {
  const isConfirmed = checkInput(tool, input);
  const { service } = connector;
  const [saved, hosts] = await Promise.all([
    readSaved(connector, userId),
    ownHostsFor(userId, tool),
  ]);
  const { name, effect } = tool;
  const call = { userId, service, saved, tool: name, effect, input };
  return runOnHomeBox(
    userId,
    { kind: "call", ...call, ownHosts: hosts },
    { name, isRead: effect === "read" || !isConfirmed },
  );
}

/** What a change on the home box would do, as things are there now. Undefined when the box has no preview for it. */
export async function previewOnHomeBox(
  userId: string,
  connector: Connector,
  tool: Tool,
  input: unknown,
): Promise<string | undefined> {
  if (!tool.hasPreview) return undefined;
  const unconfirmed = { ...Object(input), confirm: false };
  try {
    await callOnHomeBox(userId, connector, tool, unconfirmed);
  } catch (error) {
    if (error instanceof ToolError && error.code === "confirmation_required") {
      return error.preview;
    }
    throw error;
  }
  throw new Error(`${tool.name} ran without a confirmation.`);
}

/** Sends one finished API request through the machine at home. The answer is still unfiltered. */
export async function sendApiOnHomeBox(
  userId: string,
  connector: Connector,
  request: {
    method: string;
    path: string;
    query: string;
    body?: string;
    media?: string;
    headers?: Readonly<Record<string, string>>;
    effect: "read" | "write";
  },
): Promise<{
  status: number;
  contentType: string | null;
  body: string;
  cut: boolean;
  bytes: number;
}> {
  const saved = await readSaved(connector, userId);
  return (await runOnHomeBox(
    userId,
    {
      kind: "api",
      userId,
      service: connector.service,
      saved,
      method: request.method as
        | "GET"
        | "HEAD"
        | "POST"
        | "PUT"
        | "PATCH"
        | "DELETE",
      path: request.path,
      query: request.query,
      ...(request.body !== undefined && { body: request.body }),
      ...(request.media && { media: request.media }),
      ...(request.headers && { headers: { ...request.headers } }),
      effect: request.effect,
    },
    { name: connector.label, isRead: request.effect === "read" },
  )) as {
    status: number;
    contentType: string | null;
    body: string;
    cut: boolean;
    bytes: number;
  };
}

setHomeApiTransport(async (userId, service, request) => {
  const connector = homeBoxConnectors.find((each) => each.service === service);
  if (!connector) {
    throw new ToolError("internal", `No local connector ${service}.`);
  }
  return sendApiOnHomeBox(userId, connector, request);
});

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
