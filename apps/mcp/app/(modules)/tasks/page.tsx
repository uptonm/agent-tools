import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { listReposOn } from "../../../db/repos-on";
import { PageHeader } from "../../../design/page-header";
import { readTaskList } from "../../../queue/linear";
import { overview } from "../../../queue/overview";
import * as press from "./actions";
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
  const { notSaved, show, find, view } = await searchParams;
  const filter: Filter =
    show === "ideas" || show === "done" || show === "all" ? show : "open";
  const [shown, repos, list] = await Promise.all([
    overview(userId),
    reposOf(userId),
    readTaskList(userId).catch(() => undefined),
  ]);
  return (
    <>
      <PageHeader title="Tasks">
        <Button size="sm" href="#queue-settings" icon="settings">
          Queue settings
        </Button>
      </PageHeader>
      <TasksView
        overview={shown}
        repos={repos}
        press={press}
        notSaved={notSaved !== undefined}
        list={list}
        listUnavailable={list === undefined}
        filter={filter}
        find={typeof find === "string" ? find.trim().slice(0, 120) : ""}
        showNow={view === "now"}
      />
    </>
  );
}
