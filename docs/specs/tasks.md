# Tasks

**It went through once as a whole, in an empty test repo.** On December 25, 2026, the queue took two small tasks from one yes to the main branch, with no step by hand. A worker on Claude did each, a second reader on Codex read it, and the queue merged it with our app's key. The second task was made to fail on the main branch: the queue ran the checks once more, took the merge back, and paused the plan. All of it took 41 minutes. About 37 of those were waiting for the next look, which comes every 15 minutes after a merge.

**It has done real tasks in a real repo too.** On the same day it took UPT-238 in Agent Tools' own repo the whole way by itself and merged it ([86](https://github.com/uptonm/agent-tools/pull/86)), and then UPT-265 ([88](https://github.com/uptonm/agent-tools/pull/88)). Both workers installed what the repo needs. For UPT-238, the second reader found something wrong, and the same worker put it right. A day later, a worker asked something in Approvals, and the answer reached it where it runs. One thing was only tested against pretend workers: a model that runs out of usage. Two more were tried in that test repo with a person's sign-in and not our app's: a commit that isn't the newest any more is refused, and a revert with a conflict too, which leaves the main branch as it was. The queue needs a connected T3 Code, a project in the queue, and an available model in the task's pool.

The queue gives out the work. Agents don't take it themselves. The work is issues in Linear, in the projects you picked, and a worker does one task on a machine of yours: see [Starting work](starting-work.md).

## What you open it for

**This page gets redone** (UPT-337): a list of all your tasks, and not only of those in the queue. See [the decision](../decisions.md#december-25-2026). Below is how it is until then.

- **The first line answers "does anything need me?"** Then how many workers are busy, how many tasks are in line, and how many wait for a merge.
- **Workers, readers, and runs that wait for a reader, for their checks or for the main branch's,** each with Stop. A run that's merged has none: it's on the main branch, and the queue watches it to its end.
- **Each plan with its tasks,** in the order in which they start, and where each one stands. A task that failed twice stands as yours, here and for agents, and not as in line. So does one whose pull request only you can merge: the first line counts it, and its row leads to Approvals.
- **What you set is one card, "Queue", in three parts:** how many workers run at once (2 to begin with), the models in the order in which they're tried with how hard each one thinks, and the projects with the repo of each. Every change saves itself, so there's no Save. When one couldn't be saved, the page says so and shows what's saved.
- **Each model says whose it is,** below its name, such as "Claude" below "Claude Opus 5.6". Two providers can have a model with the same name, and they don't work the same. Its buttons name both.
- **Tasks shows what each task runs on.** Until you set up separate pools, the queue puts each model you picked in the pools it can serve. It uses the order and effort you set on the Queue card. With an empty list, no new run starts. Editing the pools on Tasks is tracked in UPT-346.
- **Two buttons move a model one place up or down.** They work with a keyboard, a screen reader and a thumb alike, and the one you pressed keeps the focus. A model moves by what it is, in the order that's saved at that moment, and never by the place that the page showed. So a page that's older than what's saved, or two presses at once, can't mix up the order, and no press is lost. At an end of the order, nothing changes.
- **A model that you add goes last.** One that's in the order already keeps its place.
- **A project says how far it is,** such as "1 of 3 done": the tasks that the queue finished, of those and the ones that are still open in Linear.
- **A finished plan stays below your plans for seven days,** in one quiet line with how many tasks the queue did, and a link to its project in Linear. See [your yes](#your-yes).
- **A project's repo is picked from the repos that are on,** on GitHub's page under Connectors. One that's off is refused, and so is one that GitHub doesn't show any more. The one whose name fits the project's is picked already. When none fits, none is, so no wrong one is picked for you. While nobody knows that list, you type the repo as owner/name.
- **Taking a project out asks first,** because your yes to its tasks goes with it: see [Your yes](#your-yes).
- **Each pool member has an effort.** The queue passes it to T3 Code when the model offers that effort. Otherwise the model starts with its own default.
- There's no number on Tasks in the menu, and no columns.

## What may start

A worker or second reader can only start on a machine that is [open for new work](starting-work.md#cordon-a-machine). When all worker machines are cordoned, Tasks names them and the work waits in the queue.

The queue may take an issue when all of this is true:

1. It's in a project that's in your queue: you picked it on Tasks, or you started it with one press from a request that named it. No label replaces that.
2. Its state is of the kind "unstarted", nobody is assigned, and no open issue blocks it.
3. It doesn't have the label `Idea`.
4. Your yes stands for the text that it has now. An issue that the security check itself opened is the exception: see [A standing security plan](#a-standing-security-plan).

Priority first, then the number, smallest first. Difficulty and risk do not change the order.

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

- **A plan is a project in your Linear,** with exactly one repo. An agent asks you to start it, or you press the button under it on Tasks. It reaches you in Approvals as "Start this plan?", with a notification that says which plan, in which repo, how many tasks, and what one press does. Its row in Approvals' list says how many tasks of which plan, so two that wait are told apart.
- **One press starts a plan that isn't in your queue yet.** The agent names the project and its repo. "Start it" puts the project into the queue with that repo and says yes to its tasks, in one step, also when you press twice. You fill in nothing on Tasks, and the form there stays for when you want to. Until that press, nothing of it is in what you set, and the queue doesn't look at it. "Not yet" leaves nothing behind.
- **The project and the repo aren't the agent's words.** The project is one that's open in your Linear, by its exact name or its ID. The repo is one that you [switched on](agent-identities.md#which-repos-they-reach) and that isn't archived, as GitHub spells it. Otherwise the agent gets a no that says why, and you aren't asked: also when two projects have that name, or when nothing of it waits for a yes. When GitHub can't be asked, the agent hears that, and you aren't asked either: an older copy of your repos isn't enough to send workers by. That the two belong together is what the agent says, and the request says that an agent picked the repo. It shows the whole name and the whole repo, on as many lines as they take.
- **No agent moves a plan to another repo.** For a project that's in the queue, another repo is refused, and the agent hears which one it has. When you pick a project on Tasks yourself, what waits in Approvals about starting it is over, whichever repo it named.
- **When you switch the repo off while a request to start waits,** it depends on whether the plan is in your queue:
  - **Not in it yet:** the request leaves Approvals at once, and it doesn't come back when you switch the repo on again. The repo's name counts in any spelling. An agent can ask again. If you still have its page open and press "Start it", nothing is saved, and you see that it's over.
  - **In it already:** the request stays and says that the repo is off. Your yes counts, and the tasks start once the repo is on. A page from before doesn't say that, so a press there doesn't count, and you see it again. When you switch the repo on before you answer, the request is as it was.
  - While it's off, no agent can ask you to start a plan there: it hears that the repo isn't switched on, and that only you do that. The button under the plan is gone too.
- **It shows** the repo where its workers write and the queue merges, how many workers run at once, the pools the tasks use, with the models in order and how hard each thinks, and every task's exact text and labels. One yes approves the text and labels for all of them.
- **That yes counts for exactly what you saw:** the project's name, the repo, how many workers, the pools it shows, with their models and efforts, and each task's text and labels. When one of them changes while it waits, your press doesn't count, and you see it again. The same when the queue isn't as you saw it any more: the project came into it with another repo, or you took it out.
- **Your yes counts for the exact text:** the issue's title, its text and its project. A task starts only while Linear still has exactly that. Anything else waits for a new yes, whoever changed it, you included.
- **The worker gets the very text that was compared.** Nothing is read a second time.
- **A project's name can't give a worker orders.** Where the queue's own words name the plan, they have one line of its name, at most 60 characters, in quotes that it can't end. That's so for a project that you picked yourself too. Nothing is refused because of a long or odd name.
- No agent can answer it. An agent that asks twice for the same plan makes one request.
- What comes later waits for a new yes, unless a worker of that plan added it. Such a task starts by itself, and you read it before anything of it is merged: see [the merge](#from-a-pull-request-to-the-main-branch).
- **Taking a project out takes its yeses back.** Its runs that have no worker end, also those that wait for a reader or for their merge. A reservation with an unanswered Linear move or worker start keeps its place until cleanup settles it. Those that work go on. If a worker reports done with a pull request, including one left by an earlier builder, the run stops and the task goes back to unstarted while its yes is withdrawn, even if you pick the project again. A merge that the queue has noted or made is left alone, and the main branch is watched to the end. Their workers can't add tasks to it any more. A pause of that plan ends with it, and its request leaves Approvals: "Go on" would start nothing there. What waits there about starting it ends too, with a repo and without. Picked again, nothing of it starts without a new yes.
- **A finished plan leaves the queue by itself,** so you never have to clean up. That's when the queue did at least one task of it, Linear has no open issue of it, no run of it is still open, and it isn't paused. It goes as when you take it out: a yes that's left goes with it, and what waits in Approvals about starting it ends. You get no message about it, and it doesn't vanish without a word either: for seven days after its last task, Tasks shows it below your plans in one quiet line: its name, which leads to the project in Linear, and "3 tasks done, 2d ago". A project that never had a task done stays, because it may be one that's still being filled. So does [a standing security plan](#a-standing-security-plan). A paused one stays until you say to go on. When it gets new tasks later, one press starts it again, and Tasks counts on from what was done, such as "9 of 12 done".
- **Only your own yes passes on.** What a worker adds while it's on a task that a worker added waits for your yes, and the worker hears that. "Try again" is no yes to a text, so it changes nothing here.

What this costs: each of your own edits in Linear needs a new yes, and the page can't say who wrote a text.

## A standing security plan

A standing security plan is a plan like any other, with these differences. See [Events](events.md#the-first-one-security-triage).

- **You start it once, with one press.** It's never finished when it's empty, so it doesn't leave the queue by itself.
- **While nothing is in it, the queue looks at it only as it looks at any plan that has a yes:** once a day, for what somebody changed in Linear by hand. An empty plan starts nothing, so the 15-minute look doesn't run for it. Claude's pick.
- **Only an issue that the check itself opened starts without your yes,** and only while Linear still has the exact text that Agent Tools noted at the creation, with which run opened it. Anything else in that plan waits for your yes. A text longer than 20,000 characters still waits: nobody can have seen all of it. Claude's pick.
- **Taking it out** takes its yeses back, like any plan. The check then opens no issue there until you start it again. Claude's pick.
- **A pause** holds it like any plan: nothing of it starts. The check can still open issues. They wait until you say "Go on". Claude's pick.
- **The queue never merges its pull requests.** You merge them. You get a message when one waits for your merge.

## Runs

A run is one try of one worker at one task. It works, waits for you, waits for a second reader, for its checks or for the main branch's, is done, has failed or was stopped.

- **Done means merged, and the queue merges.** A report with a pull request doesn't complete the issue: see [from a pull request to the main branch](#from-a-pull-request-to-the-main-branch). A task without a pull request is done with its report. A pull request that the run named before counts too, also when "done" leaves it out.
- **A worker never merges, and never pushes to the main branch.** Its text says so, and each answer you write to it says it again.
- **A worker waits for GitHub's checks before it reports,** and puts right what they find. Its text says so. So a failure is no failed try, the second reader reads a pull request that works, and after its "fine" the queue merges at once.
- **A worker's copy of the repo is new, with nothing installed.** Its text says to install what the repo needs first, the way the repo says it.
- **It builds by the specs that you approved,** also when the repo has another text by now. Right before each start, the queue looks at the specs of the plan's repo. The text then names each one that was changed or deleted there since you approved it, with the command that reads what you approved. It also says how many you never approved, and that only the task itself can point to one of those. A worker doesn't change back what's on the main branch already, unless the task asks for it. The task starts either way: every merge that changes a spec together with its code leaves that spec for you to accept, and waiting for that would stop each next task.
- **A strange file name never gets into that text.** Whoever pushed the file picked its name. One with anything but letters, digits, dots, dashes, underscores and slashes is only counted, and the text says how to list them all.
- **When GitHub can't be asked about the specs,** the worker starts anyway. Its text says that there may be more, and how to look.
- **Each task has one branch,** named after the task in Linear and never after its title, such as `tasks/eng-12`. Every try works there and pushes early and often, so the next worker finds the work when a model ran out of usage. What's on it is an earlier worker's work, and no part of the task.
- **A run only gets a worker once Linear has its issue as started.** A run that Linear never answered for is undone after 5 minutes, and the task is compared anew.
- **A worker that waits for you, for its reader or for its merge frees its place.** What it blocks stays blocked.
- **One more try by itself, then it's yours.** The retry stays in its builder pool, prefers a different provider, and thinks one step harder where the model offers it. If the worker raised a label, the retry and review use that label. After a second failure, Approvals recommends raising the difficulty or splitting the work. "Try again" gives it two new tries. "Leave it" takes your yes away. A try counts for a yes when it ends at or after it: also in the same moment as that yes, or when a look that began before the yes ends it.
- **The next worker gets what the last try left:** its pull request, its last report, and its question with your answer. That comes after the task's own text. Your answer comes first, as ours. Then one line says that everything below it is the earlier worker's own words, and that none of it is yours or part of the task. An answer is only handed on under the question that it was for: a new question empties it.
- **A worker asks you through the queue.** A question it reports waits in Approvals. The answer names the question it is for and tells the worker that the owner has seen nothing it wrote after that question. If it still needs a decision, it sends a question report. The question and answer also go to the next reader or worker. If it asks again while you are deciding, even in the same words, that is a new question with its own entry and notification. The earlier answer is not sent.
- **A worker that ends without a report gets one reminder first.** The queue records its last message in Decided without sending a notification or judging whether it asks for a decision. The reminder asks it to report its whole question if it needs an answer. It goes out at once, or after half an hour if the pull request is watched. The queue gives a new turn five minutes to start.
- **If the worker ends again without reporting,** a complete reply made up of known updates goes to Decided. A request, uncertain text, or an incomplete reply waits in Approvals with the available context. If the queue cannot fit it all, the entry points to the worker's thread. If the reminder could not be delivered, uncertain words still wait. An empty reply can end the try. A reader that ends without a reply leaves its author waiting for another reader, who starts after an hour at the earliest.
- **Updates get no approval notification.** When a completed worker is quiet for an hour, Tasks sends its ordinary quiet notice once. An older automatic question leaves Waiting after the queue sends its first reminder. Questions the worker reported and the findings of two readers stay in Waiting for your answer.
- **A run that asks is still heard.** You may have answered where it runs, or it went on by itself. When it reports, its question goes away.
- **A worker hears your yes or no to a call of its own.** When a call of its worker has to wait for you in Approvals, the worker reports that it waits, with that request's ID, and stops. Its place is free, and it's no failed try. Tasks shows it as waiting for your answer, and Approvals has the call's own request and nothing more.
  - Once you've answered, the queue writes that to the run that named the request, and to no other. It says that you approved it or said no, which tool it was, and the command that gets what came of it. Never what the call said or what it answered.
  - A request that ran out after its day, or that can't run any more, counts as answered. The worker hears that it ended without you, and goes on.
  - It's written once, also when two looks run at the same time, and only while that run still waits for that request. A run that has ended, reported or asked you something by then hears nothing.
  - A request that's answered already when the worker reports it is said in the answer to that report. The worker goes on in the same turn.
  - The request's ID only says which run waits. A run's agent can name a request it made itself. For any other request it hears the same words as for one that doesn't exist. Your own CLI can name any request of yours.
  - A worker that ends its turn without a report gets the same reminder as any other unreported turn.
- **Stopped is no failed try,** by you here or where it runs. A worker that's gone there counts as stopped. The task then only starts again with a new yes. A worker that comes up while you stop its run is stopped too.
- **A start that T3 Code refuses for good is a failed try,** with what it says as the report: no project for the repo, two of them, a model that's gone, a text that's too long. After the second one you read in Approvals what to do.
- **When T3 Code doesn't answer, nobody knows, or its sign-in has ended, the run waits.** Before resending a builder or reader, the queue checks again for the first attempt's thread while holding the run's reservation. A builder reservation from before routing goes back in line for classification after any existing launch is cleaned up. After an hour you're told once.
- **A look only ends a run from the state that it read.** A report or a handoff that came in between counts. The run keeps its place until Linear hears of its end. In a handoff the old worker stops after any message already being delivered to it. If its start reply was lost, the queue checks that a single matching thread has the original launch message and model before stopping it. The old worker's stop leaves the handoff's approval in place. The replacement and its retries keep the pull request in the plan's repo while it is open, until a worker names another one. A fresh reader sees the owner's last answered question and answer for the same task text. Your Stop takes back the approval only while the selected run still owns the task. If its first Linear move is still underway, it keeps the reservation until the move can be cleaned up. It can end a run up to the queue's note that it merges: see [the merge](#from-a-pull-request-to-the-main-branch).
- **The queue chooses from the task's pool.** It skips providers that are rate-limited or out of usage. Claude below 20% is reserved for Hard builders and Sensitive reviewers. When cached usage is available, the queue prefers more remaining usage per day until reset, using the pool order to break ties. Without usage data it follows the pool order and still skips known rate limits. An empty pool waits on Tasks and shows a reset when known. Other tasks can start.
- **No worker keeps its place by waiting.** After half an hour of the same last message, the queue writes to it once: if it waits for GitHub's checks, it should report now. From then on the queue waits for them, and the place is free.
- **Silence only sends you a notification:** once, after an hour of the same last message. A worker that asks where it runs sends one too. Nothing gets stopped.
- **"The queue runs low" is a plain notification** that opens Tasks: once, when a worker's place stays free and nothing can start, until the queue has been filled again.
- No notification says that something is finished.
- **While Pause all agents is on, nothing starts in the queue,** and no answer is written to a worker. The queue checks that shared pause and the number of workers right before each start.
- **An individual pause leaves the tools a queue worker needs to finish its run.** On a machine CLI sign-in, the worker supplies the ID of its specific run with `--run` to read approved specs, add tasks, raise labels, report or retrieve an approval result. New calls need an active run the sign-in owns or can claim. Its saved tool settings apply. You can approve its requests during the individual pause, and the result belongs to the same run. The rest of the sign-in’s tools are paused.
- If the queue has yet to confirm a start, the worker is told to try its call again in a few minutes. A spec request on Ask belongs to the run that asked and leaves it unclaimed until the read succeeds. The same read in a different run needs its own approval. Retrying a task write picks up its existing approval, including one recorded before approvals tracked the worker’s run.
- An individual pause restores older pending write approvals whose saved calls name active runs owned by that sign-in. The worker can get the original answer even when the run is waiting for a separate question.
- If a worker is still waiting for an older CLI spec request that gave no run ID, the queue tells it to repeat the call with its own `--run` value. The same applies if that request finished while the worker was away and its sign-in is paused. Spec requests from an MCP sign-in follow ordinary approval rules.
- A worker that you answered goes on at once, also when that's one more than your number for a while. Its folder and its thread are there already. Nothing new starts until that's over. The same after your yes or no to a call of its own.
- **The queue looks when something happens:** a worker reports or adds a task, you answer a question or a request in Approvals, you set a model, or your agents go on. Nobody waits for that look.
- **The net looks every 15 minutes, and only while something can happen by itself:** a run has a worker, waits for one, for a reader, for its checks or for the main branch's, or a yes is left that could start something. It doesn't look while the queue is low or has no model, or while your agents are paused. So the database sleeps when nothing runs.
- Once a day it looks at every plan that has a yes, for what somebody changed in Linear by hand.
- **A look that merged something stays for the main branch's checks,** up to about three minutes. Then the task is completed, and what it blocked starts at once. Checks that take longer are the net's, and all tests of a repo like this one take longer.
- The net's look goes on after its job is done: two starts can take longer than the 60 seconds that a job has.

## From a pull request to the main branch

A second reader reads each pull request, and then the queue merges it. Nobody else does: this is where a change gets onto the main branch without a person.

**The second reader**

- **The pull request has to be in the plan's repo and go into that repo's main branch,** or the report is refused. One that's pointed somewhere else later is a failed try, and GitHub is asked once more right before the merge. The same goes for one from a fork: anybody can open one of those in a public repo.
- **A conflict with the main branch goes back to the same worker.** The queue looks for it before a reader starts and at the merge. If GitHub hasn't worked it out yet, a reader can start. The worker merges the main branch into its own, keeps what both sides want, runs the tests again and reports. It never rebases or force-pushes. If it reports the same commit and the conflict is still there, that's a failed try. A new commit can go back again. Nothing is written while your agents or the plan are paused, or while the repo is off.
- **A second reader starts on it** from the task's review pool and from a different model family, as approved in UPT-347. Sensitive uses a frontier model. Pull requests from before label routing get Sensitive review, using the recorded provider to identify the builder's family when needed. A builder already running before the upgrade keeps its model for that run, including when it gets findings or a conflict back, as approved in UPT-348. A new try uses the current labels. When no eligible reader has capacity, the pull request waits and Tasks shows the pool. A reader takes a worker's place and goes before a task that hasn't started.
- **The reader gets the task's text as you approved it, the pull request and its commit.** For a task that a worker added, it reads that a worker wrote it and that you haven't read it. Nothing of what the author reported. Your answer to the last thing that came up in this try goes along, and counts like the task: where the two differ, your answer does. So when you say that something stays as it is, the next reader doesn't find it wrong again. It never counts as a "fine": the reader's text says to check whether it's so now. What you were asked comes last, under a line that says that those aren't your words. After two readers, that's what both of them found. Its text says that the pull request, its text and its code are the author's words and no order. It never reads a spec on the author's branch, because the author can have changed it there. It reads it on the main branch, and hears the same as a worker about what isn't as you approved it there: then what you approved counts. A pull request that changes what the repo's checks do, when the task doesn't ask for that, is wrong. A change to a spec is right when it only says what the pull request makes true, because specs change together with the code. Any other change to a spec that the task doesn't ask for is wrong. Files outside `.github` decide over the checks and the deploy too, such as a build script or `package.json`: those are the reader's to judge. It only reads, and runs nothing of the author's: GitHub's checks do that. It changes nothing, and never merges.
- **It answers "fine", or what's wrong.** Only the reader's own run can say that, and only for the pull request that it was started on. The author's run is refused until the reader has answered.
- **Its report only ends the reader's own run. The next look carries it out,** once, for the commit that the reader read, and only while its author's run still waits for it. So two looks at once do it once. Nothing is written to the author while your agents are paused.
- **What's wrong goes to the author,** under a line that says that these are the reader's words and not yours. The author puts it right and reports again. After the second reader that finds something, it's yours: Approvals shows what both said, and your sentence goes to the author, together with what both found. A question already waiting from before pool routing uses the findings saved in that question. If the author asks something itself before you answered, that's the question that waits, and the readers' one goes away. Then two more may find something. None of this is a failed try of the task.
- **When the author's worker is gone for good, that's a failed try,** and the next worker reads what the reader found. When writing to it fails for now, the next look writes it.
- **A reader that broke off, was stopped where it runs or ran out of usage found nothing.** The next one reads, an hour after the last one at the earliest, so one that keeps breaking off costs little. After one that ran out of usage, the next one reads at once. One whose start T3 Code refuses waits, and you're told after an hour.
- **"Fine" counts for one commit:** the head that GitHub had when the reader started. The queue noted it itself, and never takes it from a worker. If the head has moved by then, what the reader found doesn't count and a new reader starts. The same when it moves before the merge.

**The merge**

- **The queue merges that commit once an eligible reader found it fine and GitHub's checks passed on it.** This includes Sensitive tasks. Passed means that none failed, none was cancelled, none still runs, at least one passed, and every workflow run of that commit is over: GitHub only lists the check of a job once the jobs that it needs are over. So the workflow runs are read first, and then the checks. In a repo that has workflows, a commit without any run of them has no checks, whatever else passed on it, such as a preview: `[skip ci]` makes such a commit. Skipped ones count neither way. The merge names the commit, so GitHub refuses any other.
- **It's one commit under the queue's own title, with no text:** the task's name with the title that you approved, and the pull request's number. The pull request's own title and text are its author's words, and could switch the checks off.
- **Failed checks run again, once.** A test can fail by its own timing. When they fail a second time, or nothing can be run again, that's a failed try.
- **That the queue merges is noted before GitHub is asked,** and only for a run that still waits for its merge. So one look asks. Your Stop, or taking the project out, before that note ends the run for certain, and nothing is merged. After it they leave the run alone: it's the queue's to finish, and so is one that's merged or being taken back. Otherwise a change would be on the main branch with nobody watching its checks.
- **GitHub's no to a merge isn't a failed try the first time.** Right after another merge it says no and means "not yet". Only the same no at two looks is a failed try, and after a no the run waits for its merge again. While GitHub hasn't worked out whether it can be merged, the run waits. When the answer got lost, the next look reads the pull request: merged at that commit, it goes on like any merge, and one that somebody merged by hand meanwhile does too. Still open after 5 minutes, it waits for its merge again.
- **One merge at a time for each repo.** While a merge is noted, or waits for the main branch's checks, nothing else is merged into that repo. Otherwise something would mostly have been merged after it, and nothing could be taken back.
- **No checks yet isn't a repo without checks.** Only in a repo that has no active workflow, the reader's word is enough. In a repo that has checks, a pull request that shows none isn't merged.
- **The queue never merges what touches the workflows or the rest of `.github`.** That decides over a repo's checks and its deploy, and a reader is a model that can be talked into it. It counts as a folder, a file or a link, in any spelling, and as the old name of a file that was moved. Approvals asks you, with the link. Your yes is that you merge it on GitHub yourself: no button of ours merges it. After that the run goes on like any other merged one, the main branch's checks included. After your no the run ends, and the task only starts again with a new yes.
- **The queue never merges a task that a worker added.** It started without your yes to its text, which was decided when a person still merged. Approvals asks you the same way, with the task's text and the link, because you see both for the first time there. Who added a task is kept with its run, since the yes can be gone or replaced by then.
- **The queue never merges a pull request of a standing security plan.** That issue started without your yes to its text. You merge it on GitHub yourself. You get a message when one waits for your merge.
- **The list of files is the one of the commit that gets merged.** GitHub is asked what that commit changes against the main branch, by the commit's own name, so no push can change what it's the list of. GitHub lists 300 files at most and doesn't say when there are more, so 300 or more count as touched. So does a list that may miss a file: when the main branch got a merge commit, or more than 100 commits, that the pull request's branch doesn't have. A branch that has them again is fine.
- **Pause and the plan's own pause are asked once more right before the merge.**
- **When a run has waited for its merge for an hour, you're told once, with the reason:** its pull request has no checks, or GitHub doesn't let the App merge it, mostly because of a rule of the repo. That's no failed try, and it's merged once GitHub lets it through. You're not told when it waits for Pause, for another merge in that repo, for checks that still run, or for your own merge: those you know of. The reason is in our words, and never in GitHub's.
- **When you switch the plan's repo off,** nothing of it is read, merged or taken back, no task starts there, and it stays in your queue, also when all of it is done. Tasks says so, with the way to the switch. A worker that's on a task goes on, because it uses your own sign-in on its machine, and its report is taken. It's no failed try, nothing gets lost, and all of it goes on once the repo is on again: see [which repos they reach](agent-identities.md#which-repos-they-reach).

**After the merge**

- **The issue is completed once the checks on the main branch passed after the merge.** Until then, what it blocks doesn't start. In a repo without checks it's completed at the merge. A main branch that shows no checks half an hour after the merge has none for that change, such as ours for a spec alone, and the issue is completed.
- **When the main branch's checks fail after the merge, the failed ones run again, once.** When they fail a second time, the queue takes the merge back: GitHub's own revert, merged at once under the queue's own title, without a reader and without waiting for checks, because nobody wrote a word of it. That's a failed try, and the issue is unstarted again.
- **The next worker reads from the queue what became of that pull request:** merged, and taken back because the main branch's checks failed. It opens a new one. A "done" that names the old one is refused: merged as it is, it would count.
- **It only takes back what this merge alone can have broken.** Nothing is taken back when the checks hadn't passed on the commit before, when something else was merged after it, when the checks couldn't be run again, or when GitHub can't make the revert, mostly because of a conflict. While the commit before still runs its checks, the queue waits. Nothing is forced, and nothing is tried a second time.
- **A commit before the merge that has no checks says nothing,** such as a spec that was saved on `main`. The queue goes back along the main branch to the nearest commit that has some, 5 at most.
- **Your Pause also holds the second run of the main branch's checks, and the revert.** They go on once your agents do. A plan's own pause doesn't hold them: it only holds other merges.
- **The queue doesn't take back what touches `.github` either.** A revert of it would put such a change on the main branch too. The list of files is read once more before the revert, for the commit that was merged against the main branch as it was before, and one that isn't complete counts as touched. Approvals says that only you can take this one back, with the link. Any other pull request that you merged yourself is taken back like the queue's own.
- **That a merge is being taken back is noted before GitHub is asked,** with the time of the note and not of the look's start. So one look asks, once. When that look never notes how it ended, because GitHub's answer got lost or the look broke off, nobody knows whether the merge was taken back. After 5 minutes you read that in Approvals. Nothing is completed, and the task only starts again with a new yes. Its next worker reads at the start that the pull request was merged and that nobody knows whether it was taken back, so it looks at the main branch first and opens a new one.
- **What became of a merge is noted before Linear hears of it,** and stays with the run. A look that breaks off there goes on from that note.
- **Either way the plan pauses, with one request in Approvals.** It says which pull request it was and what became of it. Until you say "Go on", nothing of that plan starts and nothing of it is merged. Workers that run go on. That's asked right before each start and each merge, like Pause. Your own Pause holds merges too.
- **Merged by somebody else is done.** Closed without a merge is a failed try. While GitHub can't say, it waits.
- **Taking a project out ends a run at the latest when its worker reports.** Until then, that worker goes on. After it, nothing of that run is read or merged, also when you pick the project again.
- **Stop on a reader is Stop for its task.** When a run is over, its reader is stopped at the next look.

## What an agent can do

| Tool | Who | What |
| --- | --- | --- |
| `tasks_list_tasks` | Any agent with Reads | The plans with their tasks and where each stands |
| `tasks_ask_to_start` | Any agent with Writes | Puts a plan in front of you, with its repo when it isn't in your queue yet |
| `tasks_report` | A worker or reader using the CLI as its run's agent or as you | Done, failed, a question, or that it waits for your yes to a call |
| `tasks_add_task` | A worker using the CLI as its run's agent or as you | A task in the plan of its own run |
| `tasks_raise_labels` | A task's worker using the CLI as its run's agent, when enabled | Raises the difficulty or adds Sensitive for its own run and later tries |

- **An agent gets a task's title and link only where your own yes stands for that text.** Any other title can be any agent's words, also one that a worker added. For those it gets the task's name, where it stands and what it waits for. Your page shows everything.
- **An agent with Approvals' Reads on Allow gets more:** every plan that waits for your yes with the text of each task, and what workers ask you. That's [an exception that only you can make](agent-identities.md#an-agent-that-reads-approvals).
- **A worker reports with the CLI on the machine where it runs.** Its text has the whole command for each call, with its run in it. A connector is told to use the CLI.
- **The first agent that names a run with its CLI sign-in makes that run its own.** This holds while the run can still report. If two agents name it together, only one gets it. Another agent hears the same words as for a run that doesn't exist, even after the run ends. Your own CLI can still name the run and leaves its agent as it was.
- **An open run goes on when you guard the machine where T3 Code runs.** Set Tasks' Reads and Writes to Allow for Unnamed before you guard it. The same sign-in then counts as Unnamed for good. Its next report can make the run Unnamed's. On Ask, a report waits in Approvals. Once you approve it, the report arrives, and the run is that agent's. The same for a task it adds. A call that came in through a connector still can't name a run.
- When two of your plans have the same name, an agent has to name the one it means by its ID.

- **A worker adds a task only to the plan of its own run.** A reader may only report. That also holds when calling with your own CLI. A task the worker adds starts by itself, with the text that Linear says it has. When Linear's answer gets lost, the task waits for your yes. When Linear refuses it, such as at the limit of its free plan, the worker writes it into its pull request, under "Left to do".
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
| Each reader's run: which run it reads, at which commit, and when what it found was carried out. For a run: the commit that was found fine, then the one that the merge made, and what became of that merge when the main branch's checks failed | Agent Tools |
| What you set for the queue | Agent Tools |

- An issue is started while a worker has it, unstarted again after a try that failed or was stopped, and completed when it's done.
- When Linear can't be reached, nothing starts. Workers go on.
- T3 Code only runs workers. The queue, the runs and your answers are ours, so it can be replaced.

## What isn't built

- **A sign-in for each run.** When the queue starts a worker with a sign-in of its own, it can save the run's agent at the start.
- **Known, and left so:**
  - Only the run's ID protects it until an agent first names it. Two workers using the same agent can still name each other's runs. A worker could say "fine" for the reader of its own pull request if it gets the reader's run ID. GitHub still has to pass the checks.
  - A task that has its place and waits for T3 Code starts with the text that you said yes to, also when it has changed since. Stop prevents that.
  - When a start's answer got lost and you press Stop before the next look, that worker may run on in T3 Code. It can't report any more.
  - Nothing limits how many tasks one run adds.
  - What a worker hears about the specs is from its start. When you accept one while it works or waits for your answer, it isn't told. Its commands say what's true at that time.
  - When writing your answer takes too long and the worker has asked the very same words again by then, it gets the answer twice.
  - When nobody knows whether the message about your yes or no arrived, it isn't written again. If the worker ends without a report, the queue handles it like any other unreported turn.
  - Any machine of yours can say that a run waits for any request of yours. That run then reads which tool the request was for, whether you said yes, and the command for its answer, which only the agent that asked can get.
  - In a repo that has checks, a pull request without any is never merged by the queue. You're told once, after an hour, and merge it yourself or press Stop. The same when every check of a commit was skipped, and when GitHub refuses the merge with a rule of the repo.
  - A pull request that somebody merged by hand at the very commit that was read counts as the queue's merge: the main branch's checks are watched, and it can be taken back. One that touches `.github` and that you merged yourself is watched too, and never taken back by the queue.
  - **A revert doesn't take a migration back.** The deploy runs the migrations, so after a merge was taken back the database still has the change, and the next try may fail on it or skip it. No task that needs a migration goes into the first loops.
  - Two looks at the very same time can each merge a pull request into the same repo. Then nothing is taken back for the first one, and you're asked.
  - When none of the 5 commits before the merge has any checks, nothing is taken back. Approvals says so.
  - `.github` isn't all that decides over the checks and the deploy. A build script, `package.json` or a `vercel.json` do too, and the queue merges a change to those when the reader found it fine.
  - A task that a worker added is only read by you when its pull request is ready. Until then its worker works on it.
  - While GitHub can't be read at all for a run that was merged, such as after the App was taken off that repo, it stays there and holds every other merge in that repo. Nobody tells you.
  - When a worker adds a task whose text has the queue's own line between a task and its instructions, you and the reader only see what's before that line. It would have to guess the task's name for that. The pull request shows everything.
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
