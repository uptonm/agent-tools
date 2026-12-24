import { OWNER } from "./fake-clerk";

// The hosted app's own code as it is, in a process of its own: with no part of
// Agent Tools itself in its list. It's what a rollback brings back, on the same
// database. `toolboxes.test.tsx` starts it and reads what it prints.

const [command = "", id = ""] = process.argv.slice(2);

const agents = await import("../apps/mcp/db/agents");
const presets = await import("../apps/mcp/db/presets");
const { callTool } = await import("../apps/mcp/calls/call-tool");
const { listWaiting } = await import("../apps/mcp/approvals/decide");
const { toolboxes } = await import("../apps/mcp/toolboxes");
const { connectAs } = await import("./mcp-caller");

async function agent() {
  const found = await agents.findAgent(OWNER, id);
  if (!found) throw new Error("No such agent.");
  return found;
}

const COMMANDS: Record<string, () => Promise<unknown>> = {
  /** What it has in its list. */
  parts: async () => toolboxes.map(({ service }) => service),
  /** Every tool that it shows the agent. */
  tools: async () => {
    const client = await connectAs(await agent());
    const { tools } = await client.listTools();
    return tools.map(({ name }) => name);
  },
  /** One call of a tool of the notebook. */
  call: async () =>
    callTool(await agent(), "mcp", "notebook_add_note", {
      text: "From before",
      confirm: true,
    }),
  /** The owner changes one column of Discord there, which saves the whole agent. */
  save: async () => {
    const change = { part: "discord", column: "writes", setting: "ask" };
    await agents.changePermissions(OWNER, id, change as never);
  },
  /** The owner opens Approvals there. */
  waiting: async () => (await listWaiting(OWNER)).map((request) => request.id),
  /** The owner saves a preset there without changing anything in it. */
  "save-preset": async () => {
    const preset = await presets.findPreset(OWNER, id);
    if (!preset) throw new Error("No such preset.");
    return presets.changePreset(OWNER, id, preset);
  },
};

const run = COMMANDS[command];
if (!run) throw new Error(`No command ${command}.`);
console.log(JSON.stringify((await run()) ?? null));
process.exit(0);
