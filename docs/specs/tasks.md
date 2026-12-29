# Tasks

**It went through once as a whole, in an empty test repo.** On December 25, 2026, the queue took two small tasks from one yes to the main branch, with no step by hand. A worker on Claude did each, a second reader on Codex read it, and the queue merged it with our app's key. The second task was made to fail on the main branch: the queue ran the checks once more, took the merge back, and paused the plan. All of it took 41 minutes. About 37 of those were waiting for the next look, which comes every 15 minutes after a merge.

**It has done real tasks in a real repo too.** On the same day it took UPT-238 in Agent Tools' own repo the whole way by itself and merged it ([86](https://github.com/uptonm/agent-tools/pull/86)), and then UPT-265 ([88](https://github.com/uptonm/agent-tools/pull/88)). Both workers installed what the repo needs. For UPT-238, the second reader found something wrong, and the same worker put it right. A day later, a worker asked something in Approvals, and the answer reached it where it runs. One thing was only tested against pretend workers: a model that runs out of usage. Two more were tried in that test repo with a person's sign-in and not our app's: a commit that isn't the newest any more is refused, and a revert with a conflict too, which leaves the main branch as it was. The queue needs a connected T3 Code, a project in the queue, and an available model in the task's pool.

The queue gives out the work. Agents don't take it themselves. The work is issues in Linear, in the projects you picked, and a worker does one task on a machine of yours: see [Starting work](starting-work.md).

## What you open it for

**Tasks shows your Linear issues, including projects outside the queue.** Type words or an issue number to search. Add, edit or remove filters for Title, Tags and Status. You can include or exclude matches. Status starts at Open and also offers Ideas, Done and All. Clearing every filter shows All. Save the current filters as this browser’s default for Tasks. The URL keeps the active filters, so a direct link, reload or Back restores that view.

Typing previews the issues already loaded. A committed text search can look up more results in Linear. Older issues still have page links. When the page has only part of the list, counts reflect what is shown and progress rings are hidden.

Projects start collapsed. A project appears only when it has matching tasks, counted before you expand it. Search reveals matches with their parents, even when the parent is done. Clearing search restores the previous folds. Up and Down move focus between visible project headings and tasks. Space toggles a project and Enter opens a focused task. Hover highlights its title, and keyboard focus outlines the row.

A task number opens Linear. A title opens the description, status, labels, routing details, review, checks and links. The list uses icons for difficulty, risk, scan changes and the worker provider. The task page gives the details in words. **Related approvals** links to individual requests across the task’s runs, including worker questions and applicable plan decisions, with the time requested and whether each is open or closed. The Tasks link returns to the list at that row.

**Open T3 session** opens the recorded session for a task in progress. It appears on the task, in the list and in Now. Approvals and Activity tied to a run open that run’s session. A run without a usable session shows **No session recorded**. Done and archived tasks keep their history. It shows each recorded role, machine, model, start, end and outcome, with the latest start first. A builder that fixes a conflict in the same thread has two roles and counts as one session. Older queue runs can recover their links when the original recorded launch identifies both the machine's T3 environment and the thread. Opening a session still requires access in T3 Code.

`tasks_get_task` returns the current session, the history and the count of distinct sessions for the task it can read. A worker using an active run ID can only read that run's task.

- **Now answers "does anything need me?"** Then how many places are busy on each worker machine, how many tasks are in line, how many are in review or checks, and how many wait for your merge. It lists builders and reviewers by their roles, also when one asks a question. Next follows the queue's order across enabled projects and says when it only sees part of the queue. It sits beside the list on a wide screen. On a phone, expand Now above the list without leaving it.
- **Workers, readers, and runs that wait for a reader, for their checks or for the main branch's,** each with Stop. A run that's merged has none: it's on the main branch, and the queue watches it to its end.
- **Each plan with its tasks,** in the order in which they start, and where each one stands. A task that failed twice stands as yours, here and for agents, and not as in line. So does one whose pull request only you can merge: the first line counts it, and its row leads to Approvals.
- **Queue settings** opens in a dialog on a desktop and on its own page on a phone. From your own browser session you can set the primary machine’s worker capacity (2 to begin with) and edit the five model pools. Set additional worker machines on Machines. Changes apply when the queue picks up new work. People already working keep going.
- **Where the next task goes** shows a likely provider for each tier from current availability and usage. A reviewer's choice also depends on who built the task. Open a tier to see its ordered pool, with the provider's logo, model and effort on each row. When usage is known, the provider's tightest current limit appears as a percentage left. Usage has the details.
- **The order breaks ties when models have the same usage headroom.** Drag a model by its handle, use the arrow keys on the handle, or open the row and use the move buttons. A model moves by its ID in the saved order. An added model goes last. You can reset a pool to its default order, models and efforts.
- **Tasks shows what each task runs on.** The queue uses the previous model order until you choose **Use these pools** or make your first valid pool edit. Either applies all five pools.
- **Every pool edit saves itself.** A pool needs at least three models from two providers. A reviewer pool also needs at least two model families. A change that breaks one of these rules is refused, and the reason appears by the pool.
- **A model can have a different effort in each pool.** Its choices come from T3 Code. One that offers no choice starts with its own default.
- **A project's repo is picked when you approve starting the plan,** from the repos that are on under GitHub in Connectors. Project headings show Linear progress. Expanding one reveals its tasks.
- **A finished plan stays in Done and All for seven days,** in one quiet line with how many tasks the queue did, and a link to its project in Linear. See [your yes](#your-yes).
- There's no number on Tasks in the menu.

## Editing tasks and plans

Each edit tool starts Off. On Ask you review the call before it runs. On Allow a confirmed call runs immediately. Approving an edit never approves the work.

- `tasks_update_task` changes title, body, labels, priority or state. Give the complete list of labels. Only you can remove Sensitive in Linear. A change to the title, body or any label withdraws task approval, even a spelling correction or a higher difficulty. Priority and state alone keep approval. They can change when work starts.
- `tasks_move_to_project` moves the task and withdraws approval. Moving it back does not restore approval. Once a builder has a reservation, wait until its run ends to change instructions, labels or project.
- `tasks_link_blocker` makes a task wait for another. `tasks_unlink_blocker` removes only that direction of blocking. Both keep approval.
- `tasks_update_project` replaces the plan overview. It leaves the repo and task approvals alone.

Use an agent sign-in through MCP. A builder on a CLI sign-in can change only its own task’s priority with its active run ID. Use `tasks_raise_labels` for a worker’s classification raise.

Activity shows who edited what and the before and after values sent to Linear. Private text appears as lengths and version fingerprints. Replacement descriptions and overviews include the agent’s name. When an edit needs fresh approval the queue withdraws the old one before writing, even if Linear never answers. Review the current task again before starting it.

## Task comments

Open a task to read its Linear comment thread. Comments show the author, time and Markdown. Replies sit under their thread, and comments added in Linear appear when you reopen the task.

Use `tasks_list_comments` to read comments and get their IDs. Under Ask, Approvals shows the exact comment page the agent would receive. `tasks_add_comment` posts Markdown and takes an optional `replyTo` ID. `tasks_edit_comment` replaces a comment the same agent posted. It needs the current version from `tasks_list_comments`. All three tools start Off and follow the agent’s tool permissions. Both writes require confirmation.

Proxy agents use their MCP sign-in. CLI agents supply the ID of an active queue run already associated with their sign-in and can only use comments on that run’s task. A shared owner machine sign-in doesn’t identify the acting agent. Agent Tools records the acting agent in Activity and marks the Linear comment with the agent’s name and whether it came from a worker run or a proxy. Editing a comment leaves the task’s approved instructions as they were.

## What may start

A worker needs a free place on a machine that is [eligible for that task](starting-work.md#queue-machines-and-capacity). When all eligible places are busy, offline or cordoned, Tasks shows the work waiting. A checkpoint [resumes where it was made](starting-work.md#drain-a-machine).

The queue may take an issue when all of this is true:

1. It's in a project you started from a request that named it. No label replaces that.
2. Its state is of the kind "unstarted", nobody is assigned, and no open issue blocks it.
3. It doesn't have the label `Idea`.
4. Your yes stands for the text that it has now. An issue that the security check itself opened is the exception: see [A standing security plan](#a-standing-security-plan).

The queue saves one dispatch order across picked projects. A task keeps its position while it waits for approval, a blocker, a machine or a model. The next eligible task can start in the meantime. High priority means moving to the top for the next free place. Nobody already working loses a place.

### Start from a task’s page

**Spike now** starts research on an idea. **Research now** starts a waiting spike. The worker reports findings to the Linear issue, and its run cannot add build tasks or submit a pull request.

**Build now** approves the title, text, project and labels shown on the page and gives that task priority for the next free worker slot. When the issue changes after the page opens, the press has to be made again on the current text. A change after approval still needs a fresh yes before the queue can start the task. The owner makes this press from their own browser session.

**Build all** approves and prioritizes the task texts shown under the epic in one press. Blocked tasks wait for the tasks that block them. The usual project, machine, model and pause rules still apply. A priority press leaves running workers in place.

### Control the queue through a proxy

Each control starts Off. Give a trusted proxy its own MCP sign-in. On Ask, only you can approve the call. On Allow the proxy can act for you without another press. Worker CLI sign-ins cannot use these controls, even over MCP.

- `queue_list` shows the dispatch line, positions, counts, blockers, wait states and active workers with their machines and models. Give `queue_get` a task number for one entry. Without a number it still gives the whole queue and settings.
- `queue_reorder` moves a waiting task to a position, counting from 1. `queue_move_to_top` moves it to 1. Neither approves anything. `queue_dequeue` takes it out of the line and keeps its approval and Linear state.
- `queue_enqueue` puts approved work at the requested position. **Allow lets the proxy approve new work on your behalf.** Only on your explicit instruction may it send the exact dispatch snapshot from `tasks_get_dispatch` to approve a build. Work added by workers still needs your own yes.
- Both stops take the current run snapshot from `tasks_get_dispatch` and a reason. Activity records the call and the proxy posts the reason on the issue. `queue_soft_kill` asks the worker to push and report progress, then waits for the verified checkpoint and the worker to stop. Choose `requeue` for a fresh run or `dequeue` to leave it out. `queue_hard_kill` stops the worker immediately and dequeues the task. Unsaved work can be lost. Both keep the approval, branch, pull request and run history.
- Use `queue_get_settings` to see capacity and model IDs. With `queue_update_settings`, a proxy can set primary worker capacity and edit one tier together. Putting a model first breaks ties. The first pool edit activates all five pools.
- `tasks_get_dispatch` shows the current task, including unapproved text. On Ask you see exactly what the agent will read. **Giving a proxy Allow on `tasks_build_now` lets it approve unapproved work for you.** Tasks added by workers still require your own approval. The proxy must use the snapshot for the exact task it read. An edit requires another look. `tasks_spike_now` and `tasks_research_now` start research only.
- `tasks_steer_run` sends words to the active worker. `tasks_pause_run` asks it to save a checkpoint and stop. It keeps its place until it does. `tasks_resume_run` releases this hold, subject to the same machine and queue checks. None of these releases a task held for your review.

### Pause a task for review

Turn on `tasks_pause_task` for an agent to let it pause an approved task before a worker takes it. It starts Off. On Ask you decide whether to apply the pause. On Allow the pause takes effect immediately. The agent gives the task number and a reason. Pausing it again keeps the first reason.

Tasks shows **Paused for you**. Open the request in Approvals to see the task and the reason. Only you can press **Release task**, even when an agent can answer other approvals for you. Leave the request open to keep the task paused.

The pause stays with the issue through edits in Linear, **Build now** and **Build all**. Other tasks in the epic can start if they’re ready. Releasing the task leaves the usual checks in place, including approval of any changed text.

## Difficulty and risk

- **Akira labels an issue when cutting the task.** In Linear, `Difficulty` is a single-select group with `Light`, `Standard`, and `Hard`. `Sensitive` is a label by itself. Its absence means Routine. Other labels stay as they are, including `Idea`.
- **Tasks shows difficulty and risk next to the type.** Sensitive has a warning tint. An issue with neither routing label starts as Standard and Routine and shows Unlabeled.
- **At pickup the queue reads the labels and scans the title and description.** It raises the risk to Sensitive on words such as may-call, permissions, approvals, keys, tokens, sessions, auth, DNS, or delete. The row shows Raised by scan. The queue keeps raises from overlapping looks, including when the task has to wait for a model. It checks the reservation again at dispatch, including on a resend. If a raise changes a pending launch, the queue replaces that run and stops any worker already launched for it. It leaves the Linear labels as the owner set them.
- **Difficulty names the builder pool and risk names the reviewer pool.** A Light, Sensitive task has a Standard builder pool. Each run records the pool, model, effort and why the queue picked it. Tasks shows those picks and says when a task is waiting for a model.
- **Workers can raise difficulty or add Sensitive** with `agent-tools tasks raise-labels` once you enable that tool for the worker's agent. Those raises go with the task into its review and retries. The task goes back in line if the current builder's model or effort is outside the new pool, or if a Light builder adds Sensitive. The handoff costs no try.
- **A worker or the scan cannot lower a classification.** Lowering a Linear label that the queue picked up or you approved takes a fresh yes in Approvals. If you approve a lower difficulty or approve Routine after removing Sensitive, workers and scans honor that choice for the same text. To change your choice later, update the label in Linear and approve it again from Tasks. A task that already has a builder's reservation keeps its approval for that run. A plan approval that included it before the reservation has to be opened again, and other tasks can still be approved.
- **When the text changes before a run starts,** the row and the new approval both show the labels and scan for the new text.

A text that's longer than your page shows, 20,000 characters, can't get a yes: you can't have seen all of it. It isn't ready, and the page says why.

## Your yes

A plan request has its own Approvals page. The decision details show the repository, task texts and labels, and what approving puts in the queue. The agent can supply its reason, risks, recommendation and evidence. Once you approve or decline, the next waiting request opens and you can return to the answer from Decided.

- **A plan is a project in your Linear,** with exactly one repo. An agent asks you to start it, or you press the button under it on Tasks. It reaches you in Approvals as "Start this plan?", with a notification that says which plan, in which repo, how many tasks, and what one press does. Its row in Approvals' list says how many tasks of which plan, so two that wait are told apart.
- **One press starts a plan that isn't in your queue yet.** The agent names the project and its repo. "Start it" puts the project into the queue with that repo and says yes to its tasks, in one step, also when you press twice. You fill in nothing on Tasks, and the form there stays for when you want to. Until that press, nothing of it is in what you set, and the queue doesn't look at it. "Not yet" leaves nothing behind.
- **The project and the repo aren't the agent's words.** The project is one that's open in your Linear, by its exact name or its ID. The repo is one that you [switched on](agent-identities.md#which-repos-they-reach) and that isn't archived, as GitHub spells it. Otherwise the agent gets a no that says why, and you aren't asked: also when two projects have that name, or when nothing of it waits for a yes. When GitHub can't be asked, the agent hears that, and you aren't asked either: an older copy of your repos isn't enough to send workers by. That the two belong together is what the agent says, and the request says that an agent picked the repo. It shows the whole name and the whole repo, on as many lines as they take.
- **No agent moves a plan to another repo.** For a project that's in the queue, another repo is refused, and the agent hears which one it has. When you pick a project on Tasks yourself, what waits in Approvals about starting it is over, whichever repo it named.
- **When you switch the repo off while a request to start waits,** it depends on whether the plan is in your queue:
  - **Not in it yet:** the request leaves Approvals at once, and it doesn't come back when you switch the repo on again. The repo's name counts in any spelling. An agent can ask again. If you still have its page open and press "Start it", nothing is saved, and you see that it's over.
  - **In it already:** the request stays and says that the repo is off. Your yes counts, and the tasks start once the repo is on. A page from before doesn't say that, so a press there doesn't count, and you see it again. When you switch the repo on before you answer, the request is as it was.
  - While it's off, no agent can ask you to start a plan there: it hears that the repo isn't switched on, and that only you do that. The button under the plan is gone too.
- **It shows** the repo where its workers open and merge pull requests, how many workers run at once, the pools the tasks use, with the models in order and how hard each thinks, and every task's exact text and labels. One yes approves the text and labels for all of them.
- **That yes counts for exactly what you saw:** the project's name, the repo, how many workers, the pools it shows, with their models and efforts, and each task's text and labels. When one of them changes while it waits, your press doesn't count, and you see it again. The same when the queue isn't as you saw it any more: the project came into it with another repo, or you took it out.
- **Your yes counts for the exact text:** the issue's title, its text and its project. A task starts only while Linear still has exactly that. Anything else waits for a new yes, whoever changed it, you included.
- **The worker gets the very text that was compared.** Nothing is read a second time.
- **A project's name can't give a worker orders.** Where the queue's own words name the plan, they have one line of its name, at most 60 characters, in quotes that it can't end. That's so for a project that you picked yourself too. Nothing is refused because of a long or odd name.
- An agent you grant [the approval answer tool](agent-identities.md#an-agent-that-reads-approvals) can answer another agent's plan start request for the exact version it read. If the plan includes tasks that workers added and you haven't approved, only you can answer it. The workers' briefs say who answered for you and include their approved task text. An agent that asks twice for the same plan makes one request.
- What comes later waits for a new yes. A task added by a worker needs your own yes to start and your own press to [merge its pull request](#from-a-pull-request-to-the-main-branch).
- **Taking a project out takes its yeses back.** Its runs that have no worker end, also those that wait for your merge. A reservation with an unanswered Linear move or worker start keeps its place until cleanup settles it. Those that work go on. If a worker reports done with a pull request, including one left by an earlier builder, the run stops and the task goes back to unstarted while its yes is withdrawn, even if you pick the project again. A merge that the queue has noted or made is left alone, and the main branch is watched to the end. Their workers can't add tasks to it any more. A pause of that plan ends with it, and its request leaves Approvals: "Go on" would start nothing there. What waits there about starting it ends too, with a repo and without. Picked again, nothing of it starts without a new yes.
- **A finished plan leaves the queue by itself,** so you never have to clean up. That's when the queue did at least one task of it, Linear has no open issue of it, no run of it is still open, and it isn't paused. It goes as when you take it out: a yes that's left goes with it, and what waits in Approvals about starting it ends. You get no message about it, and it doesn't vanish without a word either: for seven days after its last task, Tasks shows it below your plans in one quiet line: its name, which leads to the project in Linear, and "3 tasks done, 2d ago". A project that never had a task done stays, because it may be one that's still being filled. So does [a standing security plan](#a-standing-security-plan). A paused one stays until you say to go on. When it gets new tasks later, one press starts it again, and Tasks counts on from what was done, such as "9 of 12 done".
- **Only your own yes can start a worker-added task.** A yes applies to the exact task text you reviewed. "Try again" gives the existing task another attempt under its current approval and gives no approval to tasks its workers add.

What this costs: each of your own edits in Linear needs a new yes, and the page can't say who wrote a text.

## A standing security plan

A standing security plan is a plan like any other, with these differences. See [Events](events.md#the-first-one-security-triage).

- **You start it once, with one press.** It's never finished when it's empty, so it doesn't leave the queue by itself.
- **While nothing is in it, the queue looks at it only as it looks at any plan that has a yes:** once a day, for what somebody changed in Linear by hand. An empty plan starts nothing, so the 15-minute look doesn't run for it. Claude's pick.
- **Only an issue that the check itself opened starts without your yes,** and only while Linear still has the exact text that Agent Tools noted at the creation, with which run opened it. Anything else in that plan waits for your yes. A text longer than 20,000 characters still waits: nobody can have seen all of it. Claude's pick.
- **Taking it out** takes its yeses back, like any plan. The check then opens no issue there until you start it again. Claude's pick.
- **A pause** holds it like any plan: nothing of it starts. The check can still open issues. They wait until you say "Go on". Claude's pick.
- **You merge its pull requests.** You get a message when one waits for your merge.

## Runs

A run is one try of one worker at one task. It works, waits for you, waits for its checks or for the main branch's, is done, has failed or was stopped.

The queue keeps the T3 Code thread link for each try, including research and reviews. A retry keeps the earlier thread in the task’s history. A steer or a resume continues the same thread. When the queue sends a builder back to resolve a conflict, it records when the fixing began. Only a confirmed thread on the recorded machine supplies the link. Opening it still requires access in T3 Code.

- **A task with a pull request is finished after the merge and the main branch checks. Agent Tools itself also waits for production.** A task without a pull request is done with its report. A pull request that the run named before counts too, also when "done" leaves it out.
- **A worker works on its own branch and never pushes to the main branch.** Its brief and the answers it receives include the merge rules.
- **A worker's copy of the repo is new, with nothing installed.** Its text says to install what the repo needs first, the way the repo says it.
- **It builds by the specs that you approved,** also when the repo has another text by now. Right before each start, the queue looks at the specs of the plan's repo. The text then names each one that was changed or deleted there since you approved it, with the command that reads what you approved. It also says how many you never approved, and that only the task itself can point to one of those. A worker doesn't change back what's on the main branch already, unless the task asks for it. The task starts either way: every merge that changes a spec together with its code leaves that spec for you to accept, and waiting for that would stop each next task.
- **A strange file name never gets into that text.** Whoever pushed the file picked its name. One with anything but letters, digits, dots, dashes, underscores and slashes is only counted, and the text says how to list them all.
- **When GitHub can't be asked about the specs,** the worker starts anyway. Its text says that there may be more, and how to look.
- **Each task has one branch,** named after the task in Linear and never after its title, such as `tasks/eng-12`. Every try works there and pushes early and often, so the next worker finds the work when a model ran out of usage. What's on it is an earlier worker's work, and no part of the task.
- **A run only gets a worker once Linear has its issue as started.** A run that Linear never answered for is undone after 5 minutes, and the task is compared anew.
- **A worker that waits for you frees its place.** What it blocks stays blocked.
- **One more try by itself, then it's yours.** The retry stays in its builder pool, prefers a different provider, and thinks one step harder where the model offers it. If the worker raised a label, the retry and review use that label. After a second failure, Approvals recommends raising the difficulty or splitting the work. "Try again" gives it two new tries. "Leave it" takes your yes away. A try counts for a yes when it ends at or after it: also in the same moment as that yes, or when a look that began before the yes ends it.
- **The next worker gets what the last try left:** its pull request, its last report, and its question with your answer. That comes after the task's own text. Your answer comes first, as ours. Then one line says that everything below it is the earlier worker's own words, and that none of it is yours or part of the task. An answer is only handed on under the question that it was for: a new question empties it.
- **A worker asks you through the queue.** A question it reports waits in Approvals for a written reply from you or an agent you've granted [the approval answer tool](agent-identities.md#an-agent-that-reads-approvals). The worker gets who answered, the original question and the task text. The answer tells the worker that the person or agent who answered has seen nothing it wrote after that question. If it still needs a decision, it sends a question report. The question and answer also go to the next worker. If it asks again while you are deciding, even in the same words, that is a new question with its own entry and notification. The earlier answer is not sent.
- **A worker that ends without a report gets one reminder first.** The queue records its last message in Decided without sending a notification or judging whether it asks for a decision. The reminder asks it to report its whole question if it needs an answer. It goes out at once, or after half an hour if the pull request is watched. The queue gives a new turn five minutes to start.
- **If the worker ends again without reporting,** a complete reply made up of known updates goes to Decided. A request, uncertain text, or an incomplete reply waits in Approvals with the available context. If the queue cannot fit it all, the entry points to the worker's thread. If the reminder could not be delivered, uncertain words still wait. An empty reply can end the try.
- **Updates get no push notification.** An older automatic question leaves Waiting after the queue sends its first reminder. Questions the worker reported stay in Waiting for your answer.
- **A run that asks is still heard.** You may have answered where it runs, or it went on by itself. When it reports, its question goes away.
- **A worker hears your yes or no to a call of its own.** When a call of its worker has to wait for you in Approvals, the worker reports that it waits, with that request's ID, and stops. Its place is free, and it's no failed try. Tasks shows it as waiting for your answer, and Approvals has the call's own request and nothing more.
  - Once you've answered, the queue writes that to the run that named the request, and to no other. It says that you approved it or said no, which tool it was, and the command that gets what came of it. Never what the call said or what it answered.
  - A request that ran out after its day, or that can't run any more, counts as answered. The worker hears that it ended without you, and goes on.
  - It's written once, also when two looks run at the same time, and only while that run still waits for that request. A run that has ended, reported or asked you something by then hears nothing.
  - A request that's answered already when the worker reports it is said in the answer to that report. The worker goes on in the same turn.
  - The request's ID only says which run waits. A run's agent can name a request it made itself. For any other request it hears the same words as for one that doesn't exist. Your own CLI can name any request of yours.
  - A worker that ends its turn without a report gets the same reminder as any other unreported turn.
- **Stopped is no failed try,** by you here or where it runs. A worker that's gone there counts as stopped. After Stop on the page or a worker disappearing, the task only starts again with a new yes. The [proxy stops](#control-the-queue-through-a-proxy) keep the approval. A worker that comes up while you stop its run is stopped too.
- **A start that T3 Code refuses for good is a failed try,** with what it says as the report: no project for the repo, two of them, a model that's gone, a text that's too long. After the second one you read in Approvals what to do.
- **When T3 Code doesn't answer, nobody knows, or its sign-in has ended, the run waits.** Before resending a builder or reader, the queue checks again for the first attempt's thread while holding the run's reservation. A builder reservation from before routing goes back in line for classification after any existing launch is cleaned up. After an hour you're told once.
- **A look only ends a run from the state that it read.** A report or a handoff that came in between counts. The run keeps its place until Linear hears of its end. In a handoff the old worker stops after any message already being delivered to it. If its start reply was lost, the queue checks that a single matching thread has the original launch message and model before stopping it. The old worker's stop leaves the handoff's approval in place. The replacement and its retries keep the pull request in the plan's repo while it is open, until a worker names another one. A replacement sees the owner's last answered question and answer for the same task text. Your Stop takes back the approval only while the selected run still owns the task. If its first Linear move is still underway, it keeps the reservation until the move can be cleaned up. It can end a run until the queue notes that it has merged: see [the merge](#from-a-pull-request-to-the-main-branch).
- **The queue chooses from the task's pool.** It skips providers that are rate-limited or out of usage. Claude below 20% is reserved for Hard builders and Sensitive reviewers. When cached usage is available, the queue prefers more remaining usage per day until reset, using the pool order to break ties. Without usage data it follows the pool order and still skips known rate limits. An empty pool waits on Tasks and shows a reset when known. Other tasks can start.
- **No worker keeps its place by waiting.** After half an hour of the same last message, the queue writes to it once: if it waits for GitHub's checks, it should report now. From then on the queue waits for them, and the place is free.
- Tasks keeps worker and queue status in the app. A worker's question in Approvals can send a push with a link to the question.
- No notification says that something is finished.
- **While Pause agents and queue is on, nothing starts in the queue,** and no answer is written to a worker. The queue checks that combined pause and the number of workers right before each start. **Pause all sign-ins** leaves the queue able to start work.
- **A sign-in pause leaves the tools a queue worker needs to finish its run.** This applies to an individual pause and to Pause all sign-ins. On a machine CLI sign-in, the worker supplies the ID of its specific run with `--run` to read approved specs, add tasks, raise labels, report or retrieve an approval result. New calls need an active run the sign-in owns or can claim. Its saved tool settings apply. You can approve its requests during the sign-in pause, and the result belongs to the same run. The rest of the sign-in’s tools are paused.
- If the queue has yet to confirm a start, the worker is told to try its call again in a few minutes. A spec request on Ask belongs to the run that asked and leaves it unclaimed until the read succeeds. The same read in a different run needs its own approval. Retrying a task write picks up its existing approval, including one recorded before approvals tracked the worker’s run.
- An individual pause restores older pending write approvals whose saved calls name active runs owned by that sign-in. The worker can get the original answer even when the run is waiting for a separate question.
- If a worker is still waiting for an older CLI spec request that gave no run ID, the queue tells it to repeat the call with its own `--run` value. The same applies if that request finished while the worker was away and its sign-in is paused. Spec requests from an MCP sign-in follow ordinary approval rules.
- A worker that you answered goes on at once, also when that's one more than your number for a while. Its folder and its thread are there already. Nothing new starts until that's over. The same after your yes or no to a call of its own.
- **The queue looks when something happens:** a worker reports or adds a task, you answer a question or a request in Approvals, you set a model, or your agents go on. Nobody waits for that look.
- **The net looks every 15 minutes, and only while something can happen by itself:** a run has a worker, waits for one, for your merge or for the main branch checks, or a yes is left that could start something. It doesn't look while the queue is low or has no model, or while Pause agents and queue is on. So the database sleeps when nothing runs.
- Once a day it looks at every plan that has a yes, for what somebody changed in Linear by hand.
- **A look that merged something stays for the main branch's checks,** up to about three minutes. When the task finishes, what it blocked starts at once. Checks that take longer are the net's, and all tests of a repo like this one take longer.
- The net's look goes on after its job is done: two starts can take longer than the 60 seconds that a job has.

## From a pull request to the main branch

The worker merges its own pull request once the required checks are green. The queue checks which merges need you and then watches the main branch. The second reader and automatic merge are suspended. A pull request that was already waiting for review or automatic merge goes back to its builder.

- **Merge the main branch into the working branch when it falls behind.** Resolve conflicts, push normally and check the updated commit. Use a merge commit for the pull request. Keep shared branch history intact and never force-push an update.
- **Report the green, open pull request.** It has to be in the plan's repo, from its own branch, and into its default branch. The queue checks the head GitHub has, including its workflow runs. In a repo with workflows, a commit without a run still needs checks. The worker fixes red checks, waits for green, and follows the answer for that head. Once it merges, it reports again and verifies the deploy.
- **You merge pull requests that touch `.github`.** That includes a folder, file or link in any spelling, a renamed file's old path, and a list of changes GitHub cannot provide in full. The queue asks in Approvals with the link. Your yes is your merge on GitHub. After your no, the run ends and the task needs a new yes.
- **You merge a task that a worker added.** Approvals shows the task's text and the pull request. The run remembers who added it even if the task's original approval changes. You also merge pull requests from a standing security plan.
- **These still need your approval:** money, terms, new keys, DNS, deletions, weakening security, Clerk production, the home repo and site, and new work you haven't approved. Only you make keys.
- **When the plan or its repo is paused,** the worker waits before merging. Reports can resume once the plan and repo are active. Taking the project out withdraws the task's approval.

**After the merge**

- **In Agent Tools itself, the queue waits for green main checks and a [production train](../deployments.md) containing the merge.** A failed train leaves the merge waiting for retry. Only a failed code check can trigger the automatic revert below.
- **In other repositories the issue is completed once the checks on the main branch passed after the merge.** Until then, what it blocks doesn't start. In a repo without checks it's completed at the merge. A main branch that shows no checks half an hour after the merge has none for that change, such as ours for a spec alone, and the issue is completed.
- **When the main branch's checks fail after the merge, the failed ones run again, once.** When they fail a second time, the queue takes the merge back: GitHub's own revert, merged at once under the queue's own title, without a reader and without waiting for checks, because nobody wrote a word of it. That's a failed try, and the issue is unstarted again.
- **The next worker reads from the queue what became of that pull request:** merged, and taken back because the main branch's checks failed. It opens a new one. A "done" that names the old one is refused: merged as it is, it would count.
- **It only takes back what this merge alone can have broken.** Nothing is taken back when the checks hadn't passed on the commit before, when something else was merged after it, when the checks couldn't be run again, or when GitHub can't make the revert, mostly because of a conflict. While the commit before still runs its checks, the queue waits. Nothing is forced, and nothing is tried a second time.
- **A commit before the merge that has no checks says nothing,** such as a spec that was saved on `main`. The queue goes back along the main branch to the nearest commit that has some, 5 at most.
- **Your Pause also holds the second run of the main branch's checks, and the revert.** They go on once your agents do. A plan's own pause doesn't hold them: it only holds other merges.
- **The queue doesn't take back what touches `.github` either.** A revert of it would put such a change on the main branch too. The list of files is read once more before the revert, for the commit that was merged against the main branch as it was before, and one that isn't complete counts as touched. Approvals says that only you can take this one back, with the link. Any other pull request that you merged yourself is taken back like the queue's own.
- **That a merge is being taken back is noted before GitHub is asked,** with the time of the note and not of the look's start. So one look asks, once. When that look never notes how it ended, because GitHub's answer got lost or the look broke off, nobody knows whether the merge was taken back. After 5 minutes you read that in Approvals. Nothing is completed, and the task only starts again with a new yes. Its next worker reads at the start that the pull request was merged and that nobody knows whether it was taken back, so it looks at the main branch first and opens a new one.
- **What became of a merge is noted before Linear hears of it,** and stays with the run. A look that breaks off there goes on from that note.
- **Either way the plan pauses, with one request in Approvals.** It says which pull request it was and what became of it. Until you say "Go on", nothing of that plan starts and nothing of it is merged. Workers that run go on. That's asked right before each start and each merge, like Pause. Your own Pause holds merges too.
- **The queue reads GitHub to confirm the merge.** Closed pull requests can't be reported as done.
- **Taking a project out ends a run at the latest when its worker reports.** Until then, that worker goes on. After it, nothing of that run is read or merged, also when you pick the project again.

## Where work waits

The repository's [throughput report](../../CONTRIBUTING.md#measure-queue-throughput) shows one day or one week beside the preceding period. It counts approvals separately from delivered tasks. A delivery needs a GitHub merge and a successful production deploy job on that merge or a later commit on the same first-parent history. The report shows stage counts, median and 90th-percentile elapsed times, open waits and missing evidence.

The queue records the approval and entry in dispatch order in the same transaction. It records pickup when the worker's identity comes back from the runner. Scheduler observations count tasks held up by machine places or model availability. Questions and approvals use the timestamps of their existing records. The report joins this with GitHub's PR and CI history and the worker disk watcher's samples.

## What an agent can do

| Tool | Who | What |
| --- | --- | --- |
| `tasks_list_tasks` | Any agent with Reads | The plans with their tasks and where each stands |
| `tasks_search` | An agent with this read enabled | Finds task or project references and titles in Linear, including outside the queue |
| `tasks_get_task` | An agent with this read enabled | Reads current approved task text, labels, blockers, project, and queue, run and pull request state |
| `tasks_create_project` | An agent in MCP with this write enabled | Creates a Linear project with its plan overview |
| `tasks_create_task` | An agent in MCP or a worker using the CLI on its own run, with this write enabled | Creates an unapproved task, idea or spike with Difficulty, optional Sensitive and blockers |
| `tasks_ask_to_start` | Any agent with Writes | Puts a plan in front of you, with its repo when it isn't in your queue yet |
| `tasks_report` | A worker using the CLI as its run's agent or as you | Checks an open PR before merging, records a merge or other completion, reports a failure or question, or waits for your yes to a call |
| `tasks_add_task` | A worker using the CLI as its run's agent or as you | A task in the plan of its own run |
| `tasks_raise_labels` | A task's worker using the CLI as its run's agent, when enabled | Raises the difficulty or adds Sensitive for its own run and later tries |

- **The task detail and queue list show task text only while the approval matches.** Search can return titles and links for work you haven't approved, including work outside the queue. The new reads start Off. On Ask, you approve the exact answer before the agent receives it. The new writes start Off and record who created the project or task in Activity and in Linear.
- **An agent with Approvals' Reads on Allow gets more:** every plan that waits for your yes with the text of each task, and what workers ask you. That's [an exception that only you can make](agent-identities.md#an-agent-that-reads-approvals).
- **A worker reports with the CLI on the machine where it runs.** Its text has the whole command for each call, with its run in it. A connector is told to use the CLI.
- **The first agent that names a run with its CLI sign-in makes that run its own.** This holds while the run can still report. If two agents name it together, only one gets it. Another agent hears the same words as for a run that doesn't exist, even after the run ends. Your own CLI can still name the run and leaves its agent as it was.
- **An open run goes on when you guard the machine where T3 Code runs.** Set Tasks' Reads and Writes to Allow for Unnamed before you guard it. The same sign-in then counts as Unnamed for good. Its next report can make the run Unnamed's. On Ask, a report waits in Approvals. Once you approve it, the report arrives, and the run is that agent's. The same for a task it adds. A call that came in through a connector still can't name a run.
- When two of your plans have the same name, an agent has to name the one it means by its ID.

- **A worker adds a task only to the plan of its own run.** A task the worker adds waits for your own approval of the text that Linear has, including if its answer gets lost. When Linear refuses it, such as at the limit of its free plan, the worker writes it into its pull request, under "Left to do".
- **A run's ID is the queue's own.** It's in the worker's text, and no tool shows one. What T3 Code calls a run never leaves the queue: not to an agent, a page or an address.
- What a worker writes is never your yes, and is shown as somebody else's words.

## What lives where

| What | Kept in |
| --- | --- |
| A task's text, state, order and what blocks it | Linear |
| A task's Difficulty and Sensitive labels | Linear |
| The labels you approved and any raises the queue has recorded | Agent Tools |
| Your yes: the issue, which text, when, the plan, and the run that added it | Agent Tools |
| Each run: its agent, the text you said yes to, its pull request, its last report or question | Agent Tools |
| The PR head checked for a run, then the commit that the merge made and what became of its checks | Agent Tools |
| What you set for the queue | Agent Tools |

- An issue is started while a worker has it, unstarted again after a try that failed or was stopped, and completed when it's done.
- When Linear can't be reached, nothing starts. Workers go on.
- T3 Code only runs workers. The queue, the runs and your answers are ours, so it can be replaced.

## What isn't built

- **A sign-in for each run.** When the queue starts a worker with a sign-in of its own, it can save the run's agent at the start.
- **Known, and left so:**
  - Only the run's ID protects it until an agent first names it. Two workers using the same agent can still name each other's runs.
  - A task that has its place and waits for T3 Code starts with the text that you said yes to, also when it has changed since. Stop prevents that.
  - When a start's answer got lost and you press Stop before the next look, that worker may run on in T3 Code. It can't report any more.
  - Nothing limits how many tasks one run adds.
  - What a worker hears about the specs is from its start. When you accept one while it works or waits for your answer, it isn't told. Its commands say what's true at that time.
  - When writing your answer takes too long and the worker has asked the very same words again by then, it gets the answer twice.
  - When nobody knows whether the message about your yes or no arrived, it isn't written again. If the worker ends without a report, the queue handles it like any other unreported turn.
  - Any machine of yours can say that a run waits for any request of yours. That run then reads which tool the request was for, whether you said yes, and the command for its answer, which only the agent that asked can get.
  - **A revert doesn't take a migration back.** The deploy runs the migrations, so after a merge was taken back the database still has the change, and the next try may fail on it or skip it. No task that needs a migration goes into the first loops.
  - When none of the 5 commits before the merge has any checks, nothing is taken back. Approvals says so.
  - You read and approve a worker-added task before a worker can start it. When its pull request is ready, you merge it yourself.
  - When a worker adds a task whose text has the queue's own line between a task and its instructions, you only see what's before that line. It would have to guess the task's name for that. The pull request shows everything.
  - Tasks shows no mark on a plan that's paused after a merge. The request is in Approvals.
  - With Tasks' Writes on Ask, an agent's request to start a plan takes two presses: one for its call, and one for the plan. On Allow it's one. Ask means that you're asked, and no rule stands behind that.
  - When you said yes to a plan that wasn't in your queue, that try failed on Linear, and you pick the same project and take it out before the next try, the next try still starts it. You said yes to exactly that.
  - GitHub is asked at most once a minute, also after it didn't answer. So for the rest of such a minute, the copy of your repos says which ones the App sees, as it does after a look that worked. Which ones you switched on counts at once.
  - Tasks never shows a plan as all done, such as "9 of 9 done": it has left the queue by then, and its line below your plans says how many tasks it had.
  - The line of a finished plan isn't saved anywhere. It's worked out from what the queue did and what Linear has now. So a project that you took out yourself when all of it was done has one too, a finished one loses it as soon as Linear has a new task of it, and while Linear can't be read the line isn't there.
  - A project whose tasks were all closed in Linear before the queue did one of them stays in the queue until you take it out.
  - When an agent asks to start new tasks of a plan in the very moment in which it leaves, that request ends unanswered, and the agent asks again with the repo. A yes that you gave by then keeps the plan in.
  - While Linear has more than 250 open issues in your picked projects, no plan leaves by itself.
  - From the no that it gets, an agent with Tasks' Reads and Writes on Allow can tell whether an open project of a name is in your Linear, and whether a repo of a name is switched on, also when Linear or GitHub are off for it.
  - When a repo gets another name on GitHub, Tasks says that its plan's repo is off, until you pick the project there again with the new name. The tools and Specs aren't affected: they know a repo by GitHub's ID, and that stays.
- Runs that a time or an event starts, and that can open tasks: see [Events](events.md). And agents' own tools to start a worker. The queue builds those.
- Muse and ChatGPT get no tasks from the queue.

## What was different before

The first version let agents take tasks. All of this is gone:

- Agents claiming a task, one at a time, and the match between what a task needs and what an agent may do.
- A claim that ran out after 30 minutes of silence, and 24 hours of waiting for another agent.
- The note of which agent wrote a task, and "Suggested by agents" on the page. Your yes to the exact text does that now.
- A "done when" line, "Not done", lineage, and links that a worker puts on an issue. Done means merged now.
- Gates as tasks, the gate at the start and the end of every epic, and "grown by half".
- The number on Tasks in the menu, and one line for each epic.
- A second tab for schedules and triggers.
