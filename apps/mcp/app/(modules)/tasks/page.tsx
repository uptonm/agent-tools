import { requireOwner } from "../../../auth/clerk";
import { PageHeader } from "../../../design/page-header";
import { overview } from "../../../queue/overview";
import { listRepos } from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import * as press from "./actions";
import { TasksView } from "./view";

export const metadata = { title: "Tasks" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The repos that a project can get: those that our App sees, as Specs last
 * read them, and nothing more about them. Undefined when that can't be read.
 */
const reposOf = (userId: string) =>
  listRepos(specsOf(userId), "owner").then(
    (repos) =>
      repos
        .filter(
          ({ goneSince, isArchived }) => goneSince === null && !isArchived,
        )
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
