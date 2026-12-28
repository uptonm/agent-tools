import {
  type AgentAnswer,
  type AnsweredCall,
  type ApprovalAnswer,
  agentAnswerSchema,
  approvalAnswerSchema,
  type CatalogTool,
  type CliPlatform,
  type ConnectorStatus,
  catalogSchema,
  cliDownloadSchema,
  cliReleaseSchema,
  connectorStatusesSchema,
  foundToolsSchema,
  type Heartbeat,
  homeBoxStatusSchema,
  homeBoxTokenSchema,
  type MachineAnswer,
  machineAnswerSchema,
  machineCodeSchema,
  type NewAgent,
  type NewMachine,
  type TerminalQuestion,
  ToolError,
  type ToolResult,
  toolResultSchema,
  type Who,
  whoSchema,
} from "@agent-tools/internal";
import { z } from "zod";
import { type SavedLogin, signedOut } from "./saved-login";

// Longer than a tool that makes several calls should take, so its error arrives first.
const TIMEOUT_MS = 60_000;

/** From before /device. After a rollback, the app can be older than the CLI. */
const TOO_NEW = "This agent-tools is newer than the app. Try again later.";

/** The only file that talks to the hosted app. */
async function send<Schema extends z.ZodType>(
  app: string,
  path: string,
  schema: Schema,
  options: {
    token?: string;
    /** Whose the token is, when it's an agent's: for what to say when it doesn't work. */
    agent?: string | undefined;
    body?: unknown;
    refusal?: string;
    /** For an address that an app from before agents signed in this way doesn't have. */
    isNew?: boolean;
    timeoutMs?: number;
  } = {},
): Promise<z.output<Schema>> {
  const { token, agent, body, refusal, timeoutMs = TIMEOUT_MS } = options;
  let response: Response;
  try {
    response = await fetch(new URL(path, app), {
      redirect: "manual",
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw new ToolError("upstream", `${app} did not answer.`, { cause });
  }
  if (response.status === 401) {
    throw new ToolError("signed_out", refusal ?? signedOut(agent));
  }
  if (response.status === 404 && options.isNew) {
    throw new ToolError("upstream", TOO_NEW);
  }
  const isText = response.headers.get("content-type")?.startsWith("text/plain");
  if (response.status === 403 && isText) {
    throw new ToolError("not_allowed", await response.text());
  }
  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!response.ok || !parsed.success) {
    throw new ToolError(
      "upstream",
      `${app} sent an unexpected response (${response.status}).`,
    );
  }
  return parsed.data;
}

/** Asks the owner to connect this machine. Returns the code that they compare. */
export async function askToConnect(
  app: string,
  machine: NewMachine,
): Promise<string> {
  const { code } = await send(app, "/api/machines", machineCodeSchema, {
    body: machine,
    refusal: TOO_NEW,
  });
  return code;
}

/** What the owner answered. */
export async function getMachineAnswer({
  app,
  token,
}: SavedLogin): Promise<MachineAnswer> {
  const { answer } = await send(app, "/api/machines", machineAnswerSchema, {
    token,
    refusal: TOO_NEW,
    timeoutMs: 10_000,
  });
  return answer;
}

export async function getCatalog(login: SavedLogin): Promise<CatalogTool[]> {
  const { tools } = await send(login.app, "/api/tools", catalogSchema, {
    token: login.token,
    agent: login.agent,
  });
  return tools;
}

export async function getConnectorStatuses(
  login: SavedLogin,
): Promise<ConnectorStatus[]> {
  const { connectors } = await send(
    login.app,
    "/api/connectors",
    connectorStatusesSchema,
    { token: login.token, agent: login.agent },
  );
  return connectors;
}

/** What this machine needs as the home box. Both are null when it isn't. An older hosted app says nothing about the tunnel. */
export async function getHomeBoxTokens(
  login: SavedLogin,
  report?: Heartbeat,
): Promise<{ token: string | null; tunnelToken: string | null | undefined }> {
  const { token, tunnelToken } = await send(
    login.app,
    report ? "/api/daemons/heartbeat" : "/api/home-box/token",
    homeBoxTokenSchema,
    { token: login.token, agent: login.agent, body: report ?? {} },
  );
  return { token, tunnelToken: token === null ? null : tunnelToken };
}

/** Whether Home Connection works, as the hosted app sees it. Any machine of the owner may ask. */
export function getHomeConnection(login: SavedLogin) {
  return send(login.app, "/api/home-box/status", homeBoxStatusSchema, {
    token: login.token,
    agent: login.agent,
  });
}

/**
 * How far this machine's clock is ahead of the hosted app's, to within a
 * second. Undefined when it doesn't say. Any answer will do, also a refusal.
 */
export async function getClockLead(app: string): Promise<number | undefined> {
  const startedAt = Date.now();
  const response = await fetch(new URL("/api/machines", app), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined);
  const theirs = Date.parse(response?.headers.get("date") ?? "");
  if (Number.isNaN(theirs)) return undefined;
  // It says whole seconds, rounded down, at some time between the two.
  return (startedAt + Date.now()) / 2 - (theirs + 500);
}

/** The tool's result with its file metadata, or its error as ours. */
export function checkedResult(result: ToolResult) {
  if (result.ok) return result;
  const { code, message, preview } = result.error;
  throw new ToolError(code, message, { preview });
}

function outputOf(result: ToolResult): unknown {
  return checkedResult(result).output;
}

async function ask(
  { app, token, agent }: SavedLogin,
  path: string,
  body?: unknown,
) {
  return outputOf(
    await send(app, path, toolResultSchema, { token, agent, body }),
  );
}

/**
 * Uses a tool. When its service has a question for the owner first, `answer`
 * returns their yes, or throws. When the owner has to approve an agent's call
 * first, `wait` gets the request and returns what came of it, or throws.
 */
export async function callTool(
  { app, token, agent }: SavedLogin,
  name: string,
  input: Record<string, unknown>,
  answer: (question: TerminalQuestion) => Promise<string>,
  wait?: (
    request: string,
    run?: string,
  ) => Promise<ReturnType<typeof checkedResult>>,
): Promise<ReturnType<typeof checkedResult>> {
  const path = `/api/tools/${encodeURIComponent(name)}`;
  const as = { token, agent };
  let result = await send(app, path, toolResultSchema, { ...as, body: input });
  while (!result.ok && result.error.question) {
    const { question } = result.error;
    const choice = await answer(question);
    const { ticket } = question;
    const body: AnsweredCall = { input, ticket, choice };
    const again = `${path}/answer`;
    result = await send(app, again, toolResultSchema, { ...as, body });
  }
  if (!result.ok && result.error.request && wait) {
    const run = name === "call_tool" ? Object(input.input).run : input.run;
    return wait(result.error.request, z.uuid().safeParse(run).data);
  }
  return checkedResult(result);
}

export async function findTools(login: SavedLogin, query: string) {
  return foundToolsSchema.parse(
    await ask(login, "/api/tools/find_tools", { query }),
  );
}

/** What became of a call that the owner had to approve first. Asking changes nothing, and can be done as often as it takes. */
export async function getApprovalAnswer(
  login: SavedLogin,
  request: string,
  run?: string,
): Promise<ApprovalAnswer> {
  const answer = await ask(login, "/api/tools/get_approval_result", {
    request,
    run,
  });
  return approvalAnswerSchema.parse(answer);
}

/** Asks the owner to let in an agent on this machine. Returns the code that they compare. */
export async function askToLetIn(
  app: string,
  agent: NewAgent,
): Promise<string> {
  const { code } = await send(app, "/api/sign-ins", machineCodeSchema, {
    body: agent,
    refusal: TOO_NEW,
    isNew: true,
  });
  return code;
}

/** What the owner answered. */
export async function getAgentAnswer({
  app,
  token,
}: SavedLogin): Promise<AgentAnswer> {
  const { answer } = await send(app, "/api/sign-ins", agentAnswerSchema, {
    token,
    refusal: TOO_NEW,
    isNew: true,
    timeoutMs: 10_000,
  });
  return answer;
}

/** Whose the sign-in is, as the hosted app sees it. */
export const getWho = ({ app, token, agent }: SavedLogin): Promise<Who> =>
  send(app, "/api/who", whoSchema, { token, agent, isNew: true });

/** The number of the newest release. */
export async function getNewestRelease(login: SavedLogin): Promise<number> {
  return cliReleaseSchema.parse(await ask(login, "/api/cli/release")).release;
}

export async function getDownload(login: SavedLogin, platform: CliPlatform) {
  return cliDownloadSchema.parse(
    await ask(login, "/api/cli/release", { platform }),
  );
}
