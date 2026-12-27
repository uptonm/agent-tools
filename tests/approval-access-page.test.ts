import { afterAll, beforeAll, expect, test } from "bun:test";
import { Pool } from "pg";
import { createAgents } from "./agent";
import { createClients, findForm, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { type LocalStack, startLocalStack } from "./local-stack";

// The actual owner pages and actions with a fake sign-in and a private fixture database.
let stack: LocalStack;
let database: Pool;
let owner: ReturnType<
  Awaited<ReturnType<typeof createClients>>["createBrowser"]
>;
let addAgent: Awaited<ReturnType<typeof createAgents>>;

beforeAll(async () => {
  stack = await startLocalStack();
  owner = (await createClients(stack)).createBrowser(OWNER);
  database = new Pool({ connectionString: stack.databaseUrl });
  addAgent = await createAgents(stack, database);
}, 120_000);

afterAll(async () => {
  await database?.end();
  await stack?.stop();
}, 20_000);

const requestTool = "self_request_tool_access";
const target = "tasks_list_tasks";
const reason = "Check which approved tasks still need my report.";

test.each(["Grant access", "Deny"])(
  "an ongoing access request offers only the intended decisions, and %s changes only the requesting agent as shown",
  async (button) => {
    const name = button === "Deny" ? "Muse" : "Atlas";
    const agent = await addAgent([], { name });
    const { rows } = await database.query(
      "select id from agents where name = $1",
      [name],
    );
    const id = rows[0].id;
    const { changePermissions, findAgent } = await import(
      "../apps/mcp/db/agents"
    );
    await changePermissions(
      OWNER,
      id,
      { tool: requestTool, setting: "ask" },
      { tool: "self_list_tools", setting: "allow" },
    );
    const request = await agent.ask(requestTool, {
      tool: target,
      access: "allow",
      reason,
    });
    const page = visible(
      await (await owner.open(`/approvals/${request}`)).text(),
    );
    const words = page.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    expect(words).toContain("Access request");
    expect(page).toMatch(
      /class="[^"]*ls-badge[^"]*"[^>]*>.*?Access request<\/span>/s,
    );
    expect(words).toContain(name);
    expect(words).toContain(reason);
    expect(words).toContain(target);
    expect(words).toContain("Off");
    expect(words).toContain("Allow");
    const buttons = (page.match(/<form.*?<\/form>/gs) ?? [])
      .filter((form) => form.includes(request))
      .map((form) => form.replace(/<[^>]*>/g, "").trim());
    expect(buttons).toEqual(["Grant access", "Deny"]);
    expect(words).not.toContain("Always allow");

    const { hidden } = findForm(page, `>${button}<`, request);
    const body = new FormData();
    for (const [key, value] of hidden) body.append(key, value);
    // The saved request determines the grant. An extra form field cannot change it.
    body.set("tool", "tasks_report");
    await owner.open("/approvals", { method: "POST", body });
    const permissions = (await findAgent(OWNER, id))?.permissions;
    const ended = visible(
      await (await owner.open(`/approvals/${request}`)).text(),
    );
    expect(ended).not.toContain(">Grant access<");
    expect(permissions?.tools.get(requestTool)).toBe("ask");
    expect(permissions?.tools.has("tasks_report")).toBe(false);
    if (button === "Grant access") {
      expect(ended).toContain("Access granted.");
      expect(permissions?.tools.get(target)).toBe("allow");
      expect(await agent.answer(request)).toMatchObject({
        ok: true,
        output: { granted: true, tool: target },
      });
    } else {
      expect(ended).toContain("Denied. Access stayed unchanged.");
      expect(permissions?.tools.has(target)).toBe(false);
      expect(await agent.answer(request)).toMatchObject({
        ok: true,
        output: { status: "denied" },
      });
    }
  },
);

test("type filters keep access requests distinct from one-time tool calls and survive opening a row", async () => {
  const agent = await addAgent([], { name: "Reviewer" });
  const { rows } = await database.query(
    "select id from agents where name = 'Reviewer'",
  );
  const { changePermissions } = await import("../apps/mcp/db/agents");
  await changePermissions(
    OWNER,
    rows[0].id,
    { tool: requestTool, setting: "ask" },
    { tool: "messages_list_sent", setting: "ask" },
  );
  const request = await agent.ask(requestTool, {
    tool: target,
    access: "ask",
    reason,
  });
  const ordinary = await agent.ask("messages_list_sent", {});
  const see = async (path: string) =>
    visible(await (await owner.open(path)).text());
  const filtered = await see("/approvals?type=access");
  const link = `/approvals/${request}?type=access`;
  expect(filtered).toContain(`href="${link}"`);
  expect(filtered).toContain("Ask until revoked");
  expect(filtered).not.toContain(ordinary);
  const detail = await see(link);
  expect(detail).toContain("Ongoing Ask access");
  expect(detail).toContain("Each use will still need your approval.");
  expect(detail).toContain(`href="/approvals?view=requests&type=access"`);
  const calls = await see("/approvals?view=requests&type=calls");
  expect(calls).toContain(`href="/approvals/${ordinary}?type=calls"`);
  expect(calls).not.toContain(request);
});
