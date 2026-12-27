import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { OWNER } from "./fake-clerk";

// The hosted app's own code without messages, in a process of its own: no
// toolbox of Agent Tools itself, no kind of decision, and no job for them.
// That's what a rollback to the version before brings back, on the same
// database. `messages.test.tsx` starts it and reads what it prints. The same
// file also runs in a checkout of that version, where it takes nothing out.

const TAKEN_OUT: [RegExp, (code: string) => string][] = [
  [
    /apps\/mcp\/toolboxes\.ts$/,
    (code) =>
      code
        .replace(/^import .*messages\/tools.*$/m, "")
        .replace(/(const entries[^=]*= )\[\n.*?\n\];/s, "$1[];"),
  ],
  [/apps\/mcp\/decision-kinds\.ts$/, () => "export const decisionKinds = {};"],
  [/apps\/mcp\/jobs\.ts$/, (code) => code.replace(/^.*[mM]essages.*$/gm, "")],
  [
    /apps\/mcp\/auth\/clerk\.ts$/,
    (code) =>
      code.replace(
        /export async function requireOwner.*?\n}\n/s,
        `export const requireOwner = async () => "${OWNER}";\n`,
      ),
  ],
];

Bun.plugin({
  name: "without messages",
  setup(build) {
    for (const [filter, change] of TAKEN_OUT) {
      build.onLoad({ filter }, async ({ path }) => ({
        contents: change(await readFile(path, "utf8")),
        loader: "ts",
      }));
    }
    build.onLoad({ filter: /\.module\.css$/ }, () => ({
      contents: "export default {};",
      loader: "js",
    }));
    build.onLoad({ filter: /next\/headers\.js$/ }, () => ({
      contents:
        "export const headers = async () => new Headers(); export const cookies = async () => new Map();",
      loader: "js",
    }));
  },
});

const [id = "", agentId = ""] = process.argv.slice(2);

const { ownToolboxes } = await import("../apps/mcp/toolboxes");
const { decisionKinds } = await import("../apps/mcp/decision-kinds");
const { jobs } = await import("../apps/mcp/jobs");
const { countWaiting } = await import("../apps/mcp/inbox/count");
const { listWaiting } = await import("../apps/mcp/inbox/list");
const { Inbox } = await import("../apps/mcp/app/(modules)/approvals/inbox");
const { Operations: ActivityPage } = await import(
  "../apps/mcp/app/(modules)/activity/operations"
);
const { AppRouterContext } = await import(
  Bun.resolveSync(
    "next/dist/shared/lib/app-router-context.shared-runtime",
    join(import.meta.dir, "../apps/mcp"),
  )
);
const decide = await import("../apps/mcp/decisions/decide");
const { findAgent } = await import("../apps/mcp/db/agents");
const { callTool } = await import("../apps/mcp/calls/call-tool");

async function textOf(page: React.ReactNode) {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return (await new Response(stream).text())
    .replace(/<script.*?<\/script>|<!--.*?-->/gs, "")
    .replace(/<[^>]*>/g, "|")
    .replace(/(\s*\|\s*)+/g, "|");
}

/** What came of it, or why it failed. */
const tried = async (act: () => Promise<unknown>) => {
  try {
    return (await act()) ?? null;
  } catch (error) {
    return `${(error as { code?: string }).code}: ${(error as Error).message}`;
  }
};

const agent = await findAgent(OWNER, agentId);
const result = {
  has: [ownToolboxes.length, Object.keys(decisionKinds).length],
  count: await countWaiting(OWNER),
  waiting: (await listWaiting(OWNER)).length,
  approvals: await textOf(Inbox({ userId: OWNER, notSaved: undefined })),
  message: await tried(async () =>
    textOf(await Inbox({ userId: OWNER, chosen: id, notSaved: undefined })),
  ),
  activity: await textOf(
    createElement(
      AppRouterContext.Provider,
      { value: {} },
      await ActivityPage({ searchParams: Promise.resolve({}) }),
    ),
  ),
  answers: [
    await tried(() => decide.answer(OWNER, id, "", { answer: "yes" })),
    await tried(() => decide.drop(OWNER, id)),
    await tried(() => decide.tryAgain(OWNER, id)),
  ],
  call:
    agent &&
    (await callTool(agent, "mcp", "messages_ask_owner", {
      text: "From before",
      confirm: true,
    })),
  jobs: await Promise.all(
    jobs.map(async ({ name, run }) => [
      name,
      await tried(() => run(new Date())),
    ]),
  ),
};
console.log(JSON.stringify(result));
process.exit(0);
