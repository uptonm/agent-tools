import type { ToolContext } from "@agent-tools/internal";
import { connect } from "./connect";
import { readMachine } from "./operations/machine";
import { readModels } from "./operations/models";
import { sendMessage, stopThread } from "./operations/send";
import { type NewThread, startThread } from "./operations/start";
import { readThread, type ThreadHistory } from "./operations/thread";
import { threadLink } from "./shown";

export { MOST_LETTERS } from "./operations/start";

/**
 * T3 Code behind the site's line to whatever runs workers, which is `Workers`
 * in apps/mcp/workers. A worker is a thread here. What only T3 Code has, such
 * as its access levels, projects and worktrees, is settled in this package.
 *
 * With the owner's sign-in this reads every thread there and starts agents on
 * their machine. So whoever calls it decides who may start or see what.
 */
export const t3CodeWorkers = (context: ToolContext) => ({
  async start(thread: NewThread) {
    const client = await connect(context);
    // First, because nothing may fail any more once the thread is there.
    const { id } = await readMachine(client);
    return `${id}/${await startThread(client, thread)}`;
  },
  async look(run: string, history?: ThreadHistory) {
    const [machine, thread] = partsOf(run);
    const now = await readThread(await connect(context), thread, history);
    return { ...now, link: threadLink(machine, thread) };
  },
  async write(run: string, text: string) {
    const [, thread] = partsOf(run);
    return sendMessage(await connect(context), thread, text);
  },
  async stop(run: string) {
    const [, thread] = partsOf(run);
    await stopThread(await connect(context), thread);
  },
  async models() {
    const { models } = await readModels(await connect(context));
    return models.map(({ id, name, providerName: provider, effort }) => ({
      ...{ id, name, provider },
      efforts: effort.values,
    }));
  },
});

/** A run's ID is the machine's and the thread's, because its link needs both. */
function partsOf(run: string): [machine: string, thread: string] {
  const [machine = "", ...thread] = run.split("/");
  return [machine, thread.join("/")];
}
