import { OWNER } from "../../../tests/fake-clerk";
import {
  ASSISTANT,
  ago,
  CODER,
  COLUMNS,
  callAs,
  FORMER,
  INSPECTOR,
  id,
  insert,
  type Place,
  seenAsBefore,
} from "./data";

/**
 * The work that the Tasks page shows: tasks that can't move, each for another
 * reason, two epics, a task that an agent works on, one that's ready, and two
 * that an agent suggested. All of it is invented. The issues are made in the fake Linear, through the
 * site's own tools, because that's inside the site.
 */

/** The fake Linear has two projects of this name, so it's named by its ID. */
const TWIN = id(52);

/** The owner allows these two to take tasks. The third may only read them. */
const MAY = [
  { agent_id: ASSISTANT, level: "allow" },
  { agent_id: CODER, level: "allow" },
  { agent_id: INSPECTOR, level: "read" },
] as const;

const writes = (part: string) => ({
  columns: [{ part, column: "writes" }],
  tools: [],
});

/** What Agent Tools knows about an issue, and Linear doesn't. */
interface Known {
  needs?: ReturnType<typeof writes>;
  for?: string;
}

const ISSUES: { title: string; project: string; state?: string; is?: Known }[] =
  [
    { title: "Write the release notes", project: "Launch" },
    { title: "Fix the sign-in page on phones", project: "Launch" },
    { title: "Set up the test server", project: "Launch", state: "Done" },
    {
      title: "Move the handbook to the shared drive",
      project: "Launch",
      is: { needs: writes("google/drive") },
    },
    {
      title: "Check the backups of the second server",
      project: TWIN,
      is: { for: FORMER },
    },
    {
      title: "Read through the firewall rules",
      project: TWIN,
      is: { for: INSPECTOR },
    },
    {
      title: "Tag the release of the second site",
      project: TWIN,
      is: { for: ASSISTANT, needs: writes("github") },
    },
    { title: "Decide on the address range", project: TWIN },
    { title: "Draw the new network plan", project: TWIN },
  ];

const [, HELD, DONE, , , , , RANGE, PLAN] = ISSUES.map(({ title }) => title);

/** Adds the work, as if the owner and two agents had used Tasks for some days. */
export async function addTasks(place: Place) {
  const { database, unfit } = place;
  const { rows: tables } = await database.query(
    "select 1 from information_schema.tables where table_schema = 'public' and table_name = 'tasks'",
  );
  // A version from before Tasks has no page for them either.
  if (tables.length === 0) {
    unfit.add("tasks");
    return;
  }
  const { rows: before } = await database.query("select id from activity");
  // Tasks is one part, and a setting is saved for each version that may read it.
  for (const { agent_id, level } of MAY) {
    const own = { agent_id, part: "tasks", level };
    await insert(place, "agent_levels", [
      { agent_id, service: "tasks", level },
    ]);
    await insert(place, "agent_part_levels", [
      { ...own, service_level: level },
    ]);
    await insert(place, "agent_columns", [{ ...own, ...COLUMNS[level] }]);
  }

  /** Calls a tool as an agent, and returns what it hears. */
  const ask = async (agent: string, tool: string, input: object) => {
    const { text, isFailure } = await callAs(place, agent, tool, { ...input });
    if (isFailure) throw new Error(`${tool} didn't work: ${text}`);
    return text;
  };
  /** The same for a tool that changes something. */
  const call = (agent: string, tool: string, input: object) =>
    ask(agent, tool, { ...input, confirm: true });

  /** Linear's name for each issue, and the row that Agent Tools has for it, by its title. */
  const made = new Map<string, { name: string; task: string }>();
  for (const [at, { title, project, state = "Todo", is }] of ISSUES.entries()) {
    const heard = await call(ASSISTANT, "linear_create_issue", {
      ...{ title, team: "ENG", project, state },
    });
    const [, issue] = heard.match(/"id": ?"([0-9a-f-]{36})"/) ?? [];
    const [, name] = heard.match(/"identifier": ?"([A-Z]+-\d+)"/) ?? [];
    if (!issue || !name) throw new Error(`${title} wasn't made: ${heard}`);
    const task = id(200 + at);
    made.set(title, { name, task });
    // These are the owner's own issues. An agent's tool made them here, and
    // the site noted that, so the note goes again.
    await database.query("delete from tasks where issue_id = $1", [issue]);
    // Only what has needs, is for one agent or was tried has a row.
    if (!is && title !== DONE) continue;
    await insert(place, "tasks", [
      {
        ...{ id: task, user_id: OWNER, issue_id: issue },
        needs: is?.needs ?? { columns: [], tools: [] },
        for_agent_id: is?.for ?? null,
        created_at: ago("2 days"),
      },
    ]);
  }
  const madeFor = (title: string | undefined) => {
    const found = made.get(title ?? "");
    if (!found) throw new Error(`There's no issue "${title}".`);
    return found;
  };

  // Each of the two comes after the other, so neither can start.
  for (const [first, then] of [
    [RANGE, PLAN],
    [PLAN, RANGE],
  ]) {
    await call(ASSISTANT, "linear_link_issues", {
      issue: madeFor(first).name,
      relation: "blocks",
      relatedIssue: madeFor(then).name,
    });
  }

  // One agent is at work, and has said where it is.
  await call(CODER, "tasks_take_task", { task: madeFor(HELD).name });
  await call(CODER, "tasks_say_where_it_is", {
    where: "The fix is written. I'm waiting for the tests of the pull request.",
  });
  await database.query(
    "update tries set started_at = now() - interval '47 minutes', heard_at = now() - interval '6 minutes' where ended_at is null",
  );
  // And it finished another one this morning.
  await insert(place, "tries", [
    {
      ...{ task_id: madeFor(DONE).task, user_id: OWNER, agent_id: CODER },
      started_at: ago("3 hours 30 minutes"),
      heard_at: ago("2 hours 10 minutes"),
      ended_at: ago("2 hours 5 minutes"),
      ending: "done",
      settled_at: ago("2 hours 5 minutes"),
    },
  ]);

  // An agent suggests a task, and rewrites one of the owner's. Both wait for
  // the owner's yes, in a version that asks for it.
  await call(ASSISTANT, "tasks_add_task", {
    title: "Warn a week before a certificate runs out",
    description:
      "The certificate of the test server ran out last month, and nobody saw it coming. Add a check that looks at every site once a day.",
    doneWhen: "a certificate with 6 days left shows up in the morning's report",
    needs: "writes:github",
    team: "ENG",
  });
  const rewritten = await call(ASSISTANT, "linear_create_issue", {
    ...{ title: "Tidy up the old branches", team: "ENG", state: "Todo" },
  });
  const [, tidy] = rewritten.match(/"id": ?"([0-9a-f-]{36})"/) ?? [];
  await database.query("delete from tasks where issue_id = $1", [tidy]);
  await call(ASSISTANT, "linear_update_issue", {
    issue: tidy,
    description:
      "Delete every branch that was merged more than a month ago. Keep the ones that start with release.",
  });

  // Somebody asks what's ready, so the number on Tasks is there on every page.
  await ask(ASSISTANT, "tasks_list_tasks", {});

  // None of this is in the activity log: it would be "just now" there, and
  // take as long as it happened to.
  await database.query("delete from activity where id <> all($1::uuid[])", [
    before.map((row) => row.id),
  ]);
  await seenAsBefore(place);
}
