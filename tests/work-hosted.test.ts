import { afterAll, beforeAll, expect, test } from "bun:test";
import { Pool } from "pg";
import { createAgent } from "./agent-client";
import { createClients, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

// Tasks on the production build of the hosted app: the first part of Agent
// Tools itself that a real build has in its list. Its tools import what imports
// the list, so this is where a build that loads them in another order shows.

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let machine: Awaited<ReturnType<typeof clients.createSignedInMachine>>;

beforeAll(async () => {
  stack = await startLocalStack({ linear: LINEAR_APP });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  await clients.connectLinear(clients.createBrowser(OWNER));
  machine = await clients.createSignedInMachine();
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

const owner = () => clients.createBrowser(OWNER);

/** Runs a command of the CLI and reads its answer. */
async function run(...argv: string[]) {
  const { stdout, stderr, exitCode } = await machine.run(...argv);
  if (exitCode !== 0) throw new Error(stderr || stdout);
  return JSON.parse(stdout);
}

test("the CLI has commands for Tasks, and a machine sees what's ready in the owner's Linear", async () => {
  const before = await run("tasks", "list-tasks");
  expect(before).toMatchObject({ tasks: [], hasMore: false });
  const { issue } = await run(
    "linear",
    "create-issue",
    ...["--title", "Fix the gate", "--team", "ENG"],
    ...["--state", "Todo", "--priority", "high", "--confirm"],
  );
  await run(
    "linear",
    "create-issue",
    ...["--title", "Someday", "--team", "ENG", "--confirm"],
  );
  expect((await run("tasks", "list-tasks")).tasks).toEqual([
    {
      task: issue.identifier,
      title: "Fix the gate",
      priority: "High",
      url: issue.url,
    },
  ]);
  expect(
    await run("tasks", "get-task", "--task", issue.identifier),
  ).toMatchObject({
    task: { task: issue.identifier, doneWhen: "Fix the gate" },
  });
  const help = await machine.run("tasks", "--help");
  expect(help.stdout).toContain("list-tasks");
  expect(help.stdout).toContain("get-task");
});

test("an agent has a row Tasks that starts off, and sees the tasks once the owner turns Reads on", async () => {
  // As Clerk is set for agents on the live site.
  Object.assign(stack.clerk.agents.settings, {
    registration: true,
    documents: true,
    audience: true,
  });
  const agent = createAgent(stack);
  await agent.signIn();
  await agent.connect();
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [agent.clientId],
  );
  const page = `/agents/${rows[0].id}`;
  await owner().submit(page, ">Allow<");
  expect(visible(await (await owner().open(page)).text())).toContain(
    "Reads show what's ready in your Linear, also while Linear is off",
  );

  const names = async () =>
    (await (await agent.connect()).listTools()).tools.map(({ name }) => name);
  expect((await names()).filter((name) => name.startsWith("tasks_"))).toEqual(
    [],
  );

  await owner().submit(page, 'name="reads:tasks"', { "reads:tasks": "allow" });
  expect((await names()).filter((name) => name.startsWith("tasks_"))).toEqual([
    "tasks_list_tasks",
    "tasks_get_task",
  ]);
  const client = await agent.connect();
  const { isError, content } = await client.callTool({
    name: "tasks_list_tasks",
    arguments: {},
  });
  const [{ text }] = content as unknown as [{ text: string }];
  expect(isError).toBeFalsy();
  expect(JSON.parse(text)).toMatchObject({
    tasks: [{ title: "Fix the gate", priority: "High" }],
    hasMore: false,
  });
  const { rows: logged } = await database.query(
    "select tool, via, error_code from activity where tool like 'tasks_%' and agent_id = $1",
    [rows[0].id],
  );
  expect(logged).toEqual([
    { tool: "tasks_list_tasks", via: "mcp", error_code: null },
  ]);
});
