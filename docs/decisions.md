# What Mike decided

One line for each decision, the newest day first. His own words are in quotes. A spec says how something works. This page says why, and what replaced what, so nobody has to look for it in a chat.

**Whoever hears a decision from Mike adds it here the same day,** changes the spec that it touches, and puts it on its Linear issue. Until Agent Tools has its own page for specs, this repo and Linear are the record. If they disagree, the newest line here counts.

## December 25, 2026

- **Mike took GitHub Pro, so that `main` can be protected.** It only changes through a pull request now, for him as the admin too. Only our own GitHub App gets past that, because Specs saves there after his yes. How it's set is in [setup](setup.md#the-rule-for-main). It replaced a guard in git on T3 Code's machine, which was built hours before and never used.
- **The rule asks for no passed checks.** Otherwise nothing could be merged when GitHub's minutes are used up and an update goes live by hand. Whoever merges looks at the checks. Claude's pick.
- **Only Specs uses the App's way past the rule.** The tool that writes a file straight onto `main` would get past it too, so it refuses there, for agents and signed-in machines alike. Claude's pick.
- **Workers still lose his GitHub sign-in with step 5.** With it, an agent on T3 Code's machine could still merge a pull request or turn the rule off. The direction is a second GitHub App for all agents that push, which no rule lets past. Mike gets his part as one list when step 5 comes. Claude's pick.
- **The queue never merges by itself what decides over the checks and the deploy.** When a pull request touches the workflows or the rest of `.github`, the queue asks him in Approvals with the link, and he merges it on GitHub himself or says no. No button of ours merges it. The second reader's text says the same, but a reader is a model and can be talked into it, so this is a fact in code. Other files decide over them too, such as `apps/mcp/vercel.json`, `package.json` and the build scripts: those are the reader's to judge. Claude's pick.
- **For the first loops, he merges a task that a worker added himself, on GitHub.** Such a task still starts by itself inside a plan that he approved, as decided [the day before](#queue-and-dispatch). That was when a person still merged everything. Now the queue merges, so without this, a text that nobody had read would get onto `main`. It's meant to get easier: his yes in Approvals, where he reads the text, could be enough, and then the queue merges it. He's asked once he has seen the first one. Claude's pick.
- **Opus builds on high or extra high.** By itself, T3 Code starts Claude's models on medium and Codex' on low. So each model in his order gets an effort that he can change on Tasks. That it's high until he does, for every model and for readers too, is Claude's pick.
- **The card "Queue" on Tasks is one card in three parts, made of the design kit alone.** After he set the queue up for the first loop: "We can drastically improve the design of this form btw". A first sketch wasn't made of our kit, and he said so. Of the second one, built from the kit's own parts, he said: "New design looks good". So workers at once, the models and the projects each have one line with their one control, every change saves itself, a model moves with two buttons and says what it does right now, and a project's repo is picked from the ones that our App sees: see [the spec](specs/tasks.md#what-you-open-it-for). It replaced a form with three add forms and a Save for each field. Where the built card says more than the sketch, such as "done" instead of "merged" and "Writes and reads" when one model is left, that's Claude's pick.
- **Workers build by the spec that he approved, also when the repo has another text.** In the first full loop, the repo said "2 in the morning" and what he had approved said 1. The worker's copy only has what the repo says. So now the queue looks right before each start and names those specs in the text. The other way was that such a task waits until he has pressed "Accept it". But each merge that changes a spec together with its code leaves one to accept, so every next task would wait for him. Claude's pick.
- **He can tap an address in an agent's message, and sees the whole address before it opens.** "Yes, but show me the whole address first." He picked that in the first real question that an agent sent him. Any agent on Allow can write to him, so nothing opens or loads by itself, and an address never hides behind other words: see [messages](specs/messages.md#an-address-in-a-message). This replaced an address that he could only copy.
- **There's an empty private repo for tries, `uptonm/agent-tools-test`.** He said yes to it. What decides over a real repo is tried there first, under the same rule for `main`. It isn't deleted without his yes.
- **T3 Code works with Agent Tools, tried for real.** He signed in there once, from his computer. So it's on the Connectors page now.
- **Google's tools stay the way they are, also after February 1, 2027.** From that day, Google wants agents to go through its own servers and not through its APIs. "My gut says we stick with our approach until it becomes a blocker. I don't think it's a huge concern for a private app." So the earlier Gmail, Calendar and Drive tools stay on the APIs, the newer ones go on through Google's servers, and nothing gets built for it before that day. Google writes that it holds such calls to its standard quotas then, not that it refuses them. After February 1, somebody tries one read each with an earlier Gmail, Calendar and Drive tool. If Google refuses, `packages/google/way.ts` changes. That check is Claude's pick.
- **A run and a task are two kinds of work.** A run is a job that just happens, such as a morning briefing or the review of a pull request, and it isn't in Linear. A task is real work, and goes through the queue. Claude's idea was that every schedule and every event makes a task: "it makes sense for a lot of things, but not all. … how would we handle like scheduled, like code review of pull requests? How would we handle a schedule event that's like a morning briefing type thing?" A run may open tasks: "I could totally see a scheduled job that goes and spawns a job that triages like security vulnerabilities and opens tickets to resolve them. So that's kind of like a hybrid approach. But it still kind of separates the two bins."
- **An event always starts a run, and the run decides what comes of it.** A run changes no code. Tasks that it opens wait for his yes, unless he turned that off for that run. These are Claude's picks from what he said. He heard them and didn't object.
- **Rules and skills are one system, and memory is another.** "I think what really we should be separating the system into the concept of rules and skills, which are things that get added to the prompt of any run that is using T3. And the concept of memory, which is things that are recalled. So we'll have a tool to recall memory, we'll have a tool to store memories." This replaced the plan from the day before, one page with rules and notes. That they become two plans, with rules and skills first, is Claude's pick. Both are ideas until he has said yes to the text of their specs.
- **Artifacts are only HTML and Markdown, and live in the repo.** "HTML and Markdown artifacts, and let's just use the repo for storage for now to save space, and then we just need something that can render Markdown with like inline mermaid visualizations, HTML files with some basic JavaScript and CSS. That type of thing." This replaced the plan from the day before: Vercel Blob, with limits, 30 days, and Keep. That they're under `docs/artifacts/` of the repo that the work is about, only in private repos, that they're saved like a spec and without a run of CI, and that Specs draws Mermaid too, are Claude's picks. It's an idea until he has said yes to the text of the spec.
- **What we need from him is one press, wherever that's possible.** On five steps to add a project to the queue and start its plan: "I would prefer if this was something where I could just press a button to say, okay, like go do it, and it just does all the in queuing." So he gets no form that an agent could have filled in, and no steps on another page. An agent asks to start a plan that isn't in the queue yet, with its repo, and his one yes picks it and starts it. A spec that waits for him follows the same rule. The rule, and that it goes for specs too, is Claude's reading of what he said.
- **The order after the first real plan:** a switch for each repo on GitHub's page, then workers with their own sign-ins and the security check of T3 Code's machine, rules and skills, runs on a schedule or an event with security triage first, memory, and artifacts with Mermaid in Specs first. Claude listed it, and he said: "Yep, it works great".
- **The first two of these are built by hand, and the rest goes through the queue,** each once he has said yes to its spec. The first two decide who may reach what, and the queue needs them before it runs without him. That's Claude's answer to his question.
- **Claude on Boris as a worker is parked.** "I mean, isn't that what T3 is for?" His own Claude Code on that machine is "something that I have just as a glass break solution for myself." So no agent ever uses it.
- **Four ideas stay parked until he misses them:** the iPhone app to approve from the lock screen, undo, chats that wake up by themselves after his answer, and all of his repos in one. Claude asked whether he'd miss any of them: "Nope, those are good to stay parked." A worker that goes on after his answer isn't one of them, because the queue does that already.
- **Messages between agents, and advisors, are parked.** First "I was really envisioning that the agents could talk to each other", then "The more I think about it, is this feature even really necessary, though?" and "Yeah, let's park this and come back to it." What Claude told him before that: tasks that touch the same files already run one after the other, the specs and later memory say how things work, a worker can ask him, and a second reader reads each change. It's looked at again when workers clash with each other's changes, when he keeps getting questions that another agent could have answered (then the advisor first), or when many more than two workers run in one repo. This parks the three lines about it [from the day before](#approvals-messages-notify-and-wake).
- **He picks on the site which repos Agent Tools may reach.** "right now, it seems like Agent Tools is looking at all my repos, but I'd like it to have an allow list for repos that it looks at. Because I really only care about the Agent Tools repo itself for right now." And minutes later, on the idea to use only GitHub's own list for that: "ideally for the allow list, even if we use the GitHub app to control it, I'd like if we could have a easy way to modify that list via the app itself." So GitHub's page on Connectors gets a switch for each repo, and only he can change it. What's off can't be reached, because each key that we ask GitHub for only reaches the repos that are on. A new repo starts off. GitHub's own list stays the outer wall. At the start, only `agent-tools` and `agent-tools-test` are on. How it's done is Claude's pick. Being built.
- **Security triage is the first run that gets built,** once the queue runs by itself. "Yeah, that makes sense to me." It stays an idea until he has said yes to the text of its spec.

## December 24, 2026

### The aim

- **The queue builds the rest of the roadmap.** "I honestly want to get to a state where you aren't even picking up tasks. I want us to build this queue system so that all the pending work on the roadmap gets part of the queue, and we'll just use T3 to dispatch jobs. … our conversation will just be us talking, writing specs, fine tuning, grilling them, getting them ready, cutting linear issues, and having the orchestration queue automatically pick them up and building them." So only what the queue needs is built by hand. Linear's order is then the order of the work. What has no design yet is an idea first: see below.
- **What this is:** "a highly adaptable connector system and hub for agents, and more specifically a software factory". It's as much an assistant for his day: "The whole goal of this system is to make my life easier."
- **Why specs, skills and artifacts are our own, though plain files could do it:** "The whole goal of building our own system around it is so that we can mold it to what I want over time. On day one, it's probably going to be at parallel or less powerful than what we get for free, but it'll be consistent across multiple agent interfaces, and we can shape it into exactly what I need." So these parts start thin, on top of files in a repo, with one page and one way in for every agent. What's more than that waits until he misses it.
- **A queue of work that never stands still.** "I'd much rather have a system that constantly is running workers to get through a queue of work, so it's constantly using my usage." Few workers that never stop, not many at once.
- **How it should feel:** he writes a plan with any agent. It becomes specs and tasks. Workers in T3 Code go through them, and ask when they need him. After his answer, the same worker goes on, or a new one takes over with the work so far. Any model can be the worker.
- **He doesn't fully trust his own description of the end state.** So each step goes out as small as it's useful, he uses it, and what he says changes the next one.
- **No limit that he didn't set may make something fail.** "I don't want them to fail due to a quota I didn't set." It may make something wait. This replaced the limit of five runs a day, the stop after an hour, and one task at a time for T3 Code.

### Queue and Dispatch

- **The queue is ours, and T3 Code only runs the workers.** "I don't want to use a system like T3 to manage my workflow. … T3 should be a system that is loosely coupled and just is kind of like our orchestration layer. If down the line I decide that T3 isn't the approach I want to use and I want to use a different system, I'd like to be able to replace it. So I'm wary about using it for too many things." So nothing about the workflow lives there: not the queue, its order, schedules, tries, approvals or questions. This replaced Claude's idea from an hour before, to use T3 Code's own workflows as the engine.
- **The line to T3 Code is five calls:** start a worker, look at it, write to it, stop it, and list the models that it can run on. Claude's pick. The question to ask each time: if T3 Code were gone tomorrow, would only its adapter have to be written again?
- **The queue gives out the work, and stays thin.** Agents don't take tasks themselves, so Muse and ChatGPT get none. They write plans and tasks with him instead. Which one is ready stays in Linear. Claude's pick, and it replaced claims, the match by needs, 30 minutes of silence, 24 hours of waiting for another agent, and the stop when a plan had grown by half.
- **A run gets one more try by itself, then it's his.** Silence only sends him a notification, and nothing gets stopped. When a worker's request ends after 24 hours without his answer, the task waits for him, and that's no failed try. Claude's picks.
- **One number for how many workers run at once,** which he sets: "a parallelism cap is all we need". It starts at 2. That number is Claude's pick, and it was 5 for a few hours. At the cap, work waits in line.
- **A worker that waits for him frees its place.** Claude's pick.
- **The queue only takes tasks from the Linear projects that he picks.**
- **Inside a plan that he approved, a task that a worker of the same plan adds may start.** Anything else that an agent adds waits for his yes. Claude's pick, so that there's no third exception to the rule below about getting more through another.
- **When a model is out of usage, the next one in his order takes over.** When all are out, the queue goes on at the first reset. This replaced "Agent Tools never switches by itself". Never several accounts of one provider.
- **An idea is a task that isn't ready to be built.** "I would view that as a roadmap item that is not ready to be built yet. … maybe we should have a task type that is that. It's like an idea." It's a label in Linear, in Backlog. It becomes work when he has talked it through, the spec says it, and he said yes.
- **The queue never starts an idea,** also when somebody marks it as ready by mistake. That's one check in `queue`, and the only code for it. Claude's pick.
- **He hears about it when the queue runs low,** because he's the one who can fill it. It's a plain notification that opens Tasks, once, until the queue has been filled again. Claude's pick. This replaced a Task in Approvals, because there's nothing to press.
- **His yes to a plan is the only one.** He gives it in Approvals, on "Start this plan?", for the exact text of each task. Then its tasks start by themselves, in Linear's order. That stays, also once agents on machines have their own sign-ins and T3 Code's machine is checked. Until both are done, the queue only gets small plans that he watches. Claude's pick.
- **When T3 Code was off, a schedule's missed times become one run.** Claude's pick.

### T3 Bridge

- **Agents get T3 Code through Agent Tools.** "Agents only have to onboard to us and then they get T3 for free." This replaced "no tools for agents". The tools are named for what they do, such as "start a worker", and never after T3 Code. So agents don't notice when something else runs the workers. The names are Claude's pick.
- **The T3 sign-in may be one that could also merge pull requests.** T3 Code has no smaller one.
- **Agents may get around their own settings through a T3 thread.** He isn't concerned, because T3 Code's machine gets locked down in a security audit after the build. The audit comes before the queue runs by itself.

### Approvals, Messages, Notify and Wake

- **Notifications aren't only for approvals.** "I also want you to be able to just send me a generic notification asking me to do something." So there are four kinds: Approval, Task, Question, and later Alert.
- **No notification that something is finished.** He doesn't want to follow along.
- **An agent hears his answer by itself,** as part of the events, and doesn't have to ask for it.
- **Messages is for agents among each other too,** and not only within one task. Workers in similar areas ask each other. Parked [the next day](#december-25-2026), with the two lines below.
- **Messages between agents ask him even on Allow, until he turns that off.** It's a switch on the Messages page, on from the start, so nothing about it is hidden.
- **A plan can have an advisor:** a stronger model that knows the whole plan, for workers that are simpler and cheaper, such as Grok. A question goes there first, and to him only if the advisor can't or may not decide. That order is Claude's pick.

### Specs

- **On Allow, an agent's change to a spec is saved at once,** and he can press "Put it back". On Ask, it waits for him.
- **A spec is a rendered Markdown file.** The file in the repo counts, and the page shows it, for now. He wants to own the system on top of it and shape it.

### Identity and permissions

- **Off, Ask or Allow for each tool and each agent,** in two columns, Reads and Writes. Nothing asks in secret behind Allow.
- **No agent gets more through another than it has itself.** That's Claude's rule. Only Mike can make an exception, on Allow, and the row says what it means. There are two so far: Writes for Specs, and starting or writing to a worker.
- **Every connector reads and writes.** Agent Tools is the layer that decides who may do what.
- **Presets, never roles.** A preset is a start that he can change.
- **Every CLI counts as him** until agents on machines have sign-ins of their own. One exception, Claude's pick: a change to a spec through the CLI waits for his press until then, because nobody knows which agent is behind it.
- **Claude Code on Boris, through his tunnel, is him** and no agent. "It's more a tunnel through which I can run Claude code as me on the host."

### Assistant

- **No feature of its own for a morning brief.** "I don't think it needs its own feature. I think that should be something that's just built on our schedule events and dispatch system." He has many of them, at work and at home, and "I usually only find them valuable for 3 or 4 days, and then I just start ignoring them." This replaced Claude's pick from an hour before, to make it a step of its own.
- **What reports to him regularly stays quiet when there's nothing that he has to know or do.** That's Claude's reading of it, not his words. It's for schedules and alerts, and nothing to build now. What got merged or failed at night is in Activity and on the pull requests.

### Runners, Review Gate and Events

- **All builds of private repos are meant to run on Boris,** each in a fresh machine. iOS builds stay on GitHub's Macs for now.
- **Postponed: a GitHub organization for the private repos.** It decides how strong the key on Boris has to be, so the runners are built and stay off until then. The queue doesn't have to wait for it, because updates can go live without GitHub's minutes: see [How we work](#how-we-work). Runners are the better answer once the queue runs a lot. Tests then get a machine of their own, and don't share memory with the workers.
- **The code reviewer is built on GitHub, Linear and T3 Code together.** Its simplest piece comes with the first full loop: a second model reads each change before it's merged, and a merge that breaks the site gets taken back by itself. Moving that up is Claude's pick.
- **Webhooks are the way for events in the long run.** Looking every 15 minutes comes first and stays as a safety net.

### How we work

- **Merge and deploy without asking him,** when tests and reviews pass. "Just keep merging as you go."
- **When GitHub's minutes are used up, updates go live from our own machine.** He wants to be sure that the minutes never block us. Until then, GitHub does it. The same tests run first, on exactly the commit that goes live, and the order is the same as in CI. One update at a time. The site and the CLI go out together: "rather than pushing out deploys to the Vercel app that don't actually have the associated CLI build, we are going to just manually build the CLI if we need to." So when an update changes the CLI, its release is built before the site is deployed, and published right after. If it can't be built, the site isn't deployed either. [The README](../README.md#when-githubs-minutes-are-used-up) has the steps. There's no script for it until it was done twice. The other rules are Claude's pick.
- **Everything is tracked in Linear,** always, and written down here.
- **These still wait for him:** money, new terms, new keys, DNS, deleting his data, and weakening a security check.
- **Secrets of the site are set for all environments.** "all secrets should be for all environments tho". Clerk's keys are the exception, because the production ones only work there.
- **A new version of the CLI only when the CLI changes.**
- **Each pull request shows coverage before and after, pictures, its spec and its Linear issue.**
- **He's reached through Agent Tools' own notifications,** for four things and nothing else: "use the actual notification system we just built to notify me anytime you hit a point where you need to ask me a question. Need my approval, or need me to test something or make a change that requires more access than you have." They come from one place, Claude. That part is Claude's pick. This replaced telling him in a chat.
- **Specs are kept true:** "You're keeping track of specs and any spec drift." How is in [CONTRIBUTING.md](../CONTRIBUTING.md#specs-stay-true).

## December 23, 2026

- **Agent Tools is private,** and the CLI updates without a GitHub sign-in.
- **It should stay free,** as far as possible.
- **The site isn't where a server gets set up.** Whatever is needed at home is one command of the CLI, called Home Connection.
- **One sign-in for all his sites,** and one Google project with two clients: one for Clerk and one for connectors.
- **All repos in one, some day.** "Not a problem for now."
