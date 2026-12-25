import { headers } from "next/headers";
import { requireOwner } from "../../../auth/clerk";
import { listAgents } from "../../../db/agents";
import { listMachines } from "../../../db/machines";
import { PageHeader } from "../../../design/page-header";
import { CountedHere } from "../../../frame/counted-here";
import { TASKS } from "../../../frame/modules";
import { countWaiting } from "../../../inbox/count";
import { showInNavigation } from "../../../work/count";
import { lookAtWork } from "../../../work/overview";
import { dropTask, sayYesTo } from "./actions";
import { notSavedIn, TasksView } from "./view";

export const metadata = { title: "Tasks" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The whole of the work: whether anything needs the owner, and whether it moves. */
export default async function Tasks({ searchParams }: Props) {
  const now = new Date();
  // Said before anything is waited for, so the navigation next to this page
  // shows the number that this look finds.
  const overview = await showInNavigation(
    requireOwner().then((userId) => lookAtWork(userId, now)),
  );
  const userId = await requireOwner();
  // After the look, which may have put a task in front of the owner.
  const [waiting, agents, machines] = await Promise.all([
    countWaiting(userId),
    listAgents(userId),
    listMachines(userId),
  ]);
  const names = new Map(
    [...agents, ...machines].map(({ id, name }) => [id, name]),
  );
  // The host adds it. Without one, a day is one in UTC.
  const timeZone = (await headers()).get("x-vercel-ip-timezone") ?? "UTC";
  return (
    <>
      <CountedHere path={TASKS.path} count={overview.cantMove} />
      <PageHeader title="Tasks" />
      <TasksView
        overview={overview}
        around={{
          ...{ waiting, names, timeZone, now },
          press: { yes: sayYesTo, drop: dropTask },
          notSaved: notSavedIn((await searchParams).notSaved),
        }}
      />
    </>
  );
}
