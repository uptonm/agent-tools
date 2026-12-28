import { createHash } from "node:crypto";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { sessionLinks } from "../../../db/task-sessions";
import { pageVersion } from "../../../decisions/look";
import { PageHeader } from "../../../design/page-header";
import { LoadingPage } from "../../../design/page-skeleton";
import { StreamOnOpen } from "../../../design/stream-on-open";
import { Refresh } from "../../../frame/freshness";
import { readTaskList } from "../../../queue/linear";
import { overview } from "../../../queue/overview";
import * as press from "./actions";
import { QueueShortcut } from "./queue-shortcut";
import * as settingsPress from "./settings/actions";
import { QueueSettings } from "./settings/settings";
import { extraQuery, MAX_TASK_SEARCH } from "./task-filters";
import { shortcutsOf } from "./task-list";
import type { Filter } from "./task-tree";
import { TasksView } from "./view";

export const metadata = { title: "Tasks" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The queue: what runs, what waits in line, what waits for the owner, and what they set for it. */
export default async function Tasks({ searchParams }: Props) {
  const [userId, params] = await Promise.all([requireOwner(), searchParams]);
  return (
    <StreamOnOpen fallback={<LoadingPage title="Tasks" />}>
      <TaskResults userId={userId} params={params} />
    </StreamOnOpen>
  );
}

async function TaskResults({
  userId,
  params,
}: {
  userId: string;
  params: Awaited<Props["searchParams"]>;
}) {
  const { notSaved, show, view } = params;
  const { after, find, searchShortened, cursorInvalid } = shortcutsOf(params);
  const filter: Filter =
    show === "ideas" || show === "done" || show === "all" ? show : "open";
  const version = await pageVersion(userId, "tasks");
  const queue = overview(userId);
  const queuedIds = queue.then(
    ({ plans, runs }) => [
      ...(plans ?? []).flatMap(({ tasks }) =>
        tasks.map(({ issueId }) => issueId),
      ),
      ...runs.flatMap(({ issueId }) => (issueId ? [issueId] : [])),
    ],
    () => [],
  );
  const [shown, list] = await Promise.all([
    queue,
    readTaskList(userId, { find, queuedIds, after }).catch(() => undefined),
  ]);
  const { byRun } = await sessionLinks(
    userId,
    shown.runs.map(({ id }) => id),
  );
  const ownerView = {
    ...shown,
    runs: shown.runs.map((run) => ({
      ...run,
      sessionHref: byRun.get(run.id) ?? null,
    })),
  };
  const check = checkLinear.bind(null, {
    find,
    after,
    queuedIds: [...new Set(await queuedIds)],
    saved: digest(list),
  });
  return (
    <>
      <PageHeader title="Tasks">
        <Refresh page="tasks" version={version} checkLinear={check} />
        <QueueShortcut>
          <QueueSettings overview={shown} press={settingsPress} />
        </QueueShortcut>
      </PageHeader>
      <TasksView
        overview={ownerView}
        press={press}
        notSaved={notSaved !== undefined}
        list={list}
        listUnavailable={list === undefined}
        lookup={lookup}
        extra={extraQuery(params)}
        filter={filter}
        find={find}
        searchShortened={searchShortened}
        cursorInvalid={cursorInvalid}
        after={after}
        showNow={view === "now"}
      />
    </>
  );
}

async function lookup(term: string) {
  "use server";
  const owner = await requireOwner();
  if (typeof term !== "string" || !term.trim() || term.length > MAX_TASK_SEARCH)
    return;
  return readTaskList(owner, { find: term, queuedIds: [] }).catch(
    () => undefined,
  );
}

// A bound action still receives client input. Keep the same search and
// cursor limits as the page, and bound extra lookups by issue ID.
const cursor = z.string().min(1).max(2048).optional();
const linearCheck = z.object({
  find: z.string().max(MAX_TASK_SEARCH),
  after: z.object({ open: cursor, closed: cursor, search: cursor }),
  queuedIds: z.array(z.uuid()).max(1000),
  saved: z.string().length(64),
});

async function checkLinear(input: unknown) {
  "use server";
  const owner = await requireOwner();
  const { find, after, queuedIds, saved } = linearCheck.parse(input);
  const list = await readTaskList(owner, { find, queuedIds, after });
  return digest(list) !== saved;
}

function digest(value: unknown) {
  return createHash("sha256")
    .update(
      JSON.stringify(value ?? null, (_, item) =>
        item instanceof Set ? [...item].sort() : item,
      ),
    )
    .digest("hex");
}
