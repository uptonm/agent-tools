import { requireOwner } from "../../../auth/clerk";
import { listReposOn } from "../../../db/repos-on";
import { PageHeader } from "../../../design/page-header";
import { overview } from "../../../queue/overview";
import * as press from "./actions";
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
  const { notSaved } = await searchParams;
  const [shown, repos] = await Promise.all([overview(userId), reposOf(userId)]);
  return (
    <>
      <PageHeader title="Tasks" />
      <TasksView
        overview={shown}
        repos={repos}
        press={press}
        notSaved={notSaved !== undefined}
      />
    </>
  );
}
