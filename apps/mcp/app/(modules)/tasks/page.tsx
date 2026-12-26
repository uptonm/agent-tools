import { requireOwner } from "../../../auth/clerk";
import { listReposOn } from "../../../db/repos-on";
import { PageHeader } from "../../../design/page-header";
import { readTaskList } from "../../../queue/linear";
import { overview } from "../../../queue/overview";
import * as press from "./actions";
import { QueueShortcut } from "./queue-shortcut";
import { shortcutsOf } from "./task-list";
import type { Filter } from "./task-tree";
import { TasksView } from "./view";

export const metadata = { title: "Tasks" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The repos that a project can get: those that are on. Undefined while GitHub isn't connected, and when that can't be read. */
const reposOf = (userId: string) =>
  listReposOn(userId).then(
    (repos) =>
      repos
        ?.filter(({ isArchived, isGone }) => !isArchived && !isGone)
        .map(({ name }) => name)
        .toSorted((one, other) => one.localeCompare(other)),
    () => undefined,
  );

/** The queue: what runs, what waits in line, what waits for the owner, and what they set for it. */
export default async function Tasks({ searchParams }: Props) {
  const userId = await requireOwner();
  const params = await searchParams;
  const { notSaved, show, view } = params;
  const { after, find, searchShortened, cursorInvalid } = shortcutsOf(params);
  const filter: Filter =
    show === "ideas" || show === "done" || show === "all" ? show : "open";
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
  const [shown, repos, list] = await Promise.all([
    queue,
    reposOf(userId),
    readTaskList(userId, { find, queuedIds, after }).catch(() => undefined),
  ]);
  return (
    <>
      <PageHeader title="Tasks">
        <QueueShortcut />
      </PageHeader>
      <TasksView
        overview={shown}
        repos={repos}
        press={press}
        notSaved={notSaved !== undefined}
        list={list}
        listUnavailable={list === undefined}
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
