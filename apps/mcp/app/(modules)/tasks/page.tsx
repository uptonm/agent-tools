import { requireOwner } from "../../../auth/clerk";
import { PageHeader } from "../../../design/page-header";
import { overview } from "../../../queue/overview";
import * as press from "./actions";
import { TasksView } from "./view";

export const metadata = { title: "Tasks" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The queue: what runs, what waits in line, what waits for the owner, and what they set for it. */
export default async function Tasks({ searchParams }: Props) {
  const userId = await requireOwner();
  const { notSaved } = await searchParams;
  const shown = await overview(userId);
  return (
    <>
      <PageHeader title="Tasks" />
      <TasksView
        overview={shown}
        press={press}
        notSaved={notSaved !== undefined}
      />
    </>
  );
}
