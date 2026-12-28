import { DEFAULT_POOLS, SEED_MODELS } from "../../../apps/mcp/queue/pools";
import { providerOf } from "../../../apps/mcp/queue/selection";
import { versionOf } from "../../../apps/mcp/queue/text";
import { OWNER } from "../../../tests/fake-clerk";
import { ENVIRONMENT } from "../../../tests/fake-t3-code-data";
import {
  ASSISTANT,
  ago,
  COLUMNS,
  callAs,
  id,
  insert,
  type Place,
  seenAsBefore,
} from "./data";
import {
  addRuns,
  BUILD_MACHINE,
  DEV_MACHINE,
  GROK_OPUS,
  type Started,
} from "./runs";

export const machineHistory = {
  workshop: [
    [58, 46, 71],
    [70, 51, 77],
    [72, 76, 82],
    [81, 69, 87],
    [91, 62, 93],
    [92, 67, 95],
  ],
  [BUILD_MACHINE.label]: [
    [42, 18, 49],
    [50, 35, 50],
    [48, 32, 50],
    [58, 49, 51],
    [53, 33, 52],
    [62, 38, 52],
  ],
  [DEV_MACHINE.label]: [
    [34, 21, 56],
    [37, 24, 57],
    [38, 32, 57],
    [41, 33, 57],
    [40, 27, 58],
    [46, 85, 84.9],
  ],
} as const;

/**
 * What the Tasks page shows: a plan that the owner picked for the queue, with
 * tasks that wait for their yes, one that waits for another, and the request
 * to start it in Approvals. Next to it waits the request to start a plan that
 * isn't in the queue yet. All of it is invented. The issues are made in the
 * fake Linear, through the site's own tools, because that's inside the site.
 * No worker runs: that would take a runner. What the queue asks about runs is
 * in `runs.ts`.
 */

/** The fake Linear's first project, "Launch". */
const LAUNCH = id(50);

const ISSUES = [
  {
    title: "Write the release notes",
    labels: "Light",
    description:
      "List what changed since the last release, for people who use the site. Done when docs/releases has a page for it.",
  },
  {
    title: "Fix the auth page on phones",
    description:
      "The button is cut off on a narrow screen. Done when it's whole at 320 pixels.",
  },
  {
    title: "Warn a week before a certificate runs out",
    labels: "Hard,Sensitive",
    description:
      "Add a check that looks at every site once a day. For example:\n\n```sh\ncert-check --host example.com --expires-within 7d --format morning-report --include-subdomains\n```\n\nDone when a certificate with 6 days left shows up in the morning's report.",
  },
  { title: "Tag the release", description: "After the release notes." },
];

/** These have a run already, so they aren't in the plan that waits to start. */
const STARTED = [
  { title: "Load smaller pictures on phones", state: "In Progress" },
  // Its merge was taken back, so it's in line again.
  { title: "Give the search its own page", state: "Todo" },
  { title: "Test pull requests on two versions of Node", state: "In Progress" },
  { title: "Recheck the build in a fresh browser", state: "In Progress" },
  { title: "Check links in the help pages", state: "In Progress" },
  { title: "Move help links to the new guide", state: "In Progress" },
];

/**
 * A project that's in the fake Linear and not in the queue. An agent asks to
 * start it with a repo that's on, so one press adds it.
 */
const NEW_PLAN = "Home Backups: First tasks from the queue";
const NEW_REPO = "example/basement";
const NEW_ISSUES = [
  {
    title: "Restore one file each morning",
    description:
      "Take a file from last night's copy and compare it with the one on the machine. Done when the morning's report says whether they're the same.",
  },
  {
    title: "Keep the nightly copies for 30 days",
    description:
      "They're kept for 7 days now. Done when docs/specs/backups.md and the job both say 30.",
  },
  {
    title: "Say how big each copy is",
    description: "In the morning's report, next to when it was made.",
  },
];

/** A project whose tasks are all done. It left the queue by itself, and Tasks still shows it in one line. */
const FINISHED_PLAN = "Faster start page";

/** Adds the plan, as if the owner had picked it and an agent had cut its issues. */
export async function addTasks(place: Place) {
  const { database, unfit, stack } = place;
  const { rows: tables } = await database.query(
    "select 1 from information_schema.tables where table_schema = 'public' and table_name = 'queue_settings'",
  );
  // A version from before the queue has no page for it either.
  if (tables.length === 0) {
    unfit.add("tasks");
    return;
  }
  await insert(place, "machine_cordons", [
    {
      user_id: OWNER,
      name: "workshop",
      environment: ENVIRONMENT,
    },
  ]);
  const { rows: drains } = await database.query(
    "select to_regclass('public.machine_drains') as found",
  );
  if (drains[0]?.found) {
    await database.query(
      "update machine_cordons set drain_at=now()-interval '6 minutes' where environment=$1",
      [ENVIRONMENT],
    );
    await insert(place, "machine_drains", [
      {
        user_id: OWNER,
        name: "workshop",
        environment: ENVIRONMENT,
        started_at: ago("6 minutes"),
        report: JSON.stringify({
          unavailable: false,
          observedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
          threads: [
            {
              id: "one",
              name: "Load smaller pictures on phones",
              state: "checkpoint",
              reason: "Saved and stopped",
              branch: "tasks/images",
              commit: "af26ee4730cc505f2796b361ce652adb59f43095",
            },
            {
              id: "two",
              name: "Review release notes",
              state: "waiting",
              reason: "Waiting for a pull request",
            },
            {
              id: "three",
              name: "Check onboarding links",
              state: "running",
              reason: "Waiting for a pushed checkpoint",
            },
          ],
          monitors: ["Review release notes · PR watch example/site#21"],
        }),
      },
    ]);
  }
  const { rows: capacity } = await database.query(
    "select to_regclass('public.queue_machines') as found",
  );
  if (capacity[0]?.found) {
    const { rows: helper } = await database.query(
      "select 1 from information_schema.columns where table_name = 'queue_machines' and column_name = 'power_required'",
    );
    const laptop = { environmentId: id(92), label: "Studio laptop" };
    stack.t3Code.state.links = [
      { ...laptop, access: "auto", status: "unreachable" },
      { ...BUILD_MACHINE, access: "auto", status: "reachable" },
      { ...DEV_MACHINE, access: "auto", status: "reachable" },
    ];
    await insert(place, "queue_machines", [
      {
        user_id: OWNER,
        environment: ENVIRONMENT,
        name: "workshop",
        is_primary: true,
        capacity: 0,
      },
      {
        user_id: OWNER,
        environment: laptop.environmentId,
        name: laptop.label,
        is_primary: false,
        capacity: 3,
        ...(helper.length > 0 && { power_required: true }),
      },
      ...[BUILD_MACHINE, DEV_MACHINE].map((machine, index) => ({
        user_id: OWNER,
        environment: machine.environmentId,
        name: machine.label,
        is_primary: false,
        capacity: 4 - index,
      })),
    ]);
  }
  const { rows: before } = await database.query("select id from activity");
  const own = { agent_id: ASSISTANT, part: "tasks", level: "allow" };
  await insert(place, "agent_levels", [
    { agent_id: ASSISTANT, service: "tasks", level: "allow" },
  ]);
  await insert(place, "agent_part_levels", [
    { ...own, service_level: "allow" },
  ]);
  await insert(place, "agent_columns", [{ ...own, ...COLUMNS.allow }]);
  // The same model as Claude's, from another provider.
  const { providers } = stack.t3Code.state;
  const models = providers[0]?.models.slice(0, 1) ?? [];
  const other = {
    displayName: "Grok Build",
    driverKind: "grokBuild",
    models,
    constraints: [],
  };
  const poolProviders = Array.from(
    new Set(SEED_MODELS.map(({ id }) => providerOf(id))),
  );
  const inPools = poolProviders.flatMap((providerInstanceId) => {
    const offered = SEED_MODELS.flatMap(({ id, name }) =>
      id.startsWith(`${providerInstanceId}/`)
        ? [
            {
              id: id.slice(id.indexOf("/") + 1),
              label: name,
              options: [
                { id: "effort", values: ["low", "medium", "high", "xhigh"] },
              ],
            },
          ]
        : [],
    );
    const own = {
      providerInstanceId,
      models: offered,
      constraints: [],
    };
    return [
      own,
      { ...own, providerInstanceId: `${providerInstanceId}-workers` },
    ];
  });
  stack.t3Code.state.providers = [
    ...providers.filter(
      ({ providerInstanceId }) =>
        !inPools.some(
          (entry) => entry.providerInstanceId === providerInstanceId,
        ),
    ),
    ...inPools,
    { ...other, providerInstanceId: "grok-build" },
    { ...other, providerInstanceId: "grok-build-workers" },
  ];
  await insert(place, "queue_settings", [
    {
      ...{ user_id: OWNER, workers: 2 },
      // The first one is out of usage: `runs.ts` has the run that says so.
      models: JSON.stringify([
        "claudeAgent/claude-opus-5-6",
        GROK_OPUS,
        "claudeAgent/claude-haiku-5-5",
      ]),
      pools: JSON.stringify({
        ...DEFAULT_POOLS,
        Hard: [...DEFAULT_POOLS.Hard, { model: GROK_OPUS, effort: "medium" }],
      }),
      projects: JSON.stringify([
        { id: LAUNCH, name: "Launch", repo: "github.com/acme/web" },
      ]),
    },
  ]);

  /** Calls a tool that changes something, as the agent. */
  const call = async (tool: string, input: object) => {
    const sent = { ...input, confirm: true };
    const { text, isFailure } = await callAs(place, ASSISTANT, tool, sent);
    if (isFailure) throw new Error(`${tool} didn't work: ${text}`);
    return text;
  };

  const names: string[] = [];
  const madeEpic = await call("linear_create_issue", {
    title: "Get the release ready",
    team: "ENG",
    project: "Launch",
    state: "Backlog",
  });
  const [, epic] = madeEpic.match(/"identifier": ?"([A-Z]+-\d+)"/) ?? [];
  if (!epic) throw new Error("The release epic wasn't made.");
  for (const name of ["Idea", "Spike"]) {
    await call("linear_create_label", { name });
  }
  for (const issue of ISSUES) {
    const heard = await call("linear_create_issue", {
      ...{ ...issue, team: "ENG", project: "Launch", state: "Todo" },
      parent: epic,
    });
    const [, name] = heard.match(/"identifier": ?"([A-Z]+-\d+)"/) ?? [];
    if (!name) throw new Error(`${issue.title} wasn't made: ${heard}`);
    names.push(name);
  }
  const completed = await call("linear_create_issue", {
    title: "Check the release links from a phone",
    team: "ENG",
    project: "Launch",
    state: "Done",
    parent: epic,
  });
  const [, completedId] = completed.match(/"id": ?"([^"]+)"/) ?? [];
  const [, completedName] =
    completed.match(/"identifier": ?"([A-Z]+-\d+)"/) ?? [];
  if (!completedId || !completedName) {
    throw new Error("The finished task wasn't made.");
  }
  await call("linear_create_issue", {
    title: "Show when a release is ready to review",
    team: "ENG",
    project: "Launch",
    state: "Backlog",
    labels: "Idea",
  });
  await call("linear_create_issue", {
    title: "Find which browser checks need a signed-in user",
    team: "ENG",
    project: "Launch",
    state: "Backlog",
    labels: "Spike,Sensitive",
  });
  const rootComment = await call("linear_comment_on_issue", {
    issue: names[2],
    body: "The **release checklist** is ready for review. Please check the links on a phone.",
  });
  const [, replyTo] = rootComment.match(/"id": ?"([^"]+)"/) ?? [];
  if (!replyTo) throw new Error("The sample comment wasn't made.");
  await call("linear_comment_on_issue", {
    issue: names[2],
    replyTo,
    body: "The **download link** opens on a phone.\n\n```text\nrelease-checklist-with-a-long-artifact-name-that-must-fit-on-a-phone-and-should-wrap-cleanly-at-any-screen-width\n```",
  });
  // The last one comes after the first.
  await call("linear_link_issues", {
    ...{ issue: names[0], relation: "blocks", relatedIssue: names.at(-1) },
  });
  const started: Started[] = [];
  for (const { title, state } of STARTED) {
    const description = "Done when it works on a phone too.";
    const heard = await call("linear_create_issue", {
      ...{ title, description, state, team: "ENG", project: "Launch" },
    });
    const [, issue] = heard.match(/"id": ?"([^"]+)"/) ?? [];
    const [, name] = heard.match(/"identifier": ?"([A-Z]+-\d+)"/) ?? [];
    if (!issue || !name) throw new Error(`${title} wasn't made: ${heard}`);
    const version = versionOf({ id: issue, title, description, plan: LAUNCH });
    started.push({ id: issue, name, version });
  }
  const made = await call("linear_create_project", {
    ...{ name: FINISHED_PLAN, team: "ENG" },
  });
  const [, finished] = made.match(/"id": ?"([^"]+)"/) ?? [];
  if (!finished) throw new Error(`${FINISHED_PLAN} wasn't made: ${made}`);
  await addRuns(place, LAUNCH, started, finished, {
    id: completedId,
    name: completedName,
  });
  // A previous version of the site has no pause tool.
  await insert(place, "agent_tools", [
    { agent_id: ASSISTANT, tool: "tasks_pause_task", setting: "allow" },
  ]);
  const pause = await callAs(place, ASSISTANT, "tasks_pause_task", {
    task: started[1]?.name,
    reason: "Please check which search design to use before work resumes.",
    confirm: true,
  });
  if (pause.isFailure) unfit.add("tasks_pause_task");
  // A version from before linked replacements shows just the final request.
  const { rowCount: canReplace } = await database.query(
    "select 1 from information_schema.columns where table_name='decisions' and column_name='supersedes'",
  );
  if (canReplace)
    await database.query(
      "update queue_settings set workers=1 where user_id=$1",
      [OWNER],
    );
  // The agent asks the owner to start the plan. That waits in Approvals.
  const withBrief = await callAs(place, ASSISTANT, "tasks_ask_to_start", {
    plan: "Launch",
    reason:
      "The release notes, phone fixes, and certificate warning are ready for review.",
    risk: "The certificate warning touches the morning report. Its own task is marked Sensitive.",
    recommendation:
      "Queue the plan now. The release tag waits for its dependencies.",
    evidence:
      "Open the tasks in this request to check their exact text and labels.",
    confirm: true,
  });
  // The same sample data is used to photograph older versions.
  if (withBrief.isFailure) await call("tasks_ask_to_start", { plan: "Launch" });
  if (canReplace) {
    await database.query(
      "update queue_settings set workers=2 where user_id=$1",
      [OWNER],
    );
    await insert(place, "agent_tools", [
      { agent_id: ASSISTANT, tool: "approvals_update", setting: "allow" },
    ]);
    const { rows } = await database.query(
      "select id from decisions where user_id=$1 and kind='start-plan' and about=$2 and status='waiting'",
      [OWNER, LAUNCH],
    );
    const request = rows[0].id;
    const read = await callAs(place, ASSISTANT, "approvals_get_approval", {
      id: request,
    });
    if (read.isFailure) throw new Error(read.text);
    const {
      approval: { seen },
    } = JSON.parse(read.text);
    await call("approvals_update", {
      id: request,
      seen,
      reason: "Two workers can now prepare the release together.",
    });
  }
  // And to start one that isn't in the queue, with its repo. That waits there too.
  await call("linear_create_project", { name: NEW_PLAN, team: "ENG" });
  for (const issue of NEW_ISSUES) {
    await call("linear_create_issue", {
      ...{ ...issue, team: "ENG", project: NEW_PLAN, state: "Todo" },
    });
  }
  const asked = await callAs(place, ASSISTANT, "tasks_ask_to_start", {
    ...{ plan: NEW_PLAN, repo: NEW_REPO, confirm: true },
  });
  // A version from before one press takes no repo, and has no such request to show.
  if (asked.isFailure) unfit.add("tasks_ask_to_start with a repo");

  if (canReplace) {
    const name =
      "Mobile publishing and accessibility checks for the international community newsletter and seasonal announcements";
    await call("linear_create_project", { name, team: "ENG" });
    await call("linear_create_issue", {
      title: "Verify the publish flow with a screen reader",
      team: "ENG",
      project: name,
      state: "Todo",
    });
    await insert(place, "agent_tools", [
      { agent_id: ASSISTANT, tool: "approvals_withdraw", setting: "allow" },
    ]);
    const ask = () =>
      callAs(place, ASSISTANT, "tasks_ask_to_start", {
        plan: name,
        repo: NEW_REPO,
        confirm: true,
      });
    const first = await ask();
    if (!first.isFailure) {
      const { rows } = await database.query(
        "select id from decisions where user_id=$1 and kind='start-plan' and status='waiting' order by created_at desc limit 1",
        [OWNER],
      );
      const request = rows[0]?.id;
      if (request) {
        const read = await callAs(place, ASSISTANT, "approvals_get_approval", {
          id: request,
        });
        if (!read.isFailure) {
          await call("approvals_withdraw", {
            id: request,
            seen: JSON.parse(read.text).approval.seen,
            reason: "This request used the old publishing schedule.",
          });
          await ask();
        }
      }
    }
  }

  // None of this is in the activity log: it would be "just now" there, and
  // take as long as it happened to.
  await database.query("delete from activity where id <> all($1::uuid[])", [
    before.map((row) => row.id),
  ]);
  await seenAsBefore(place);
}
