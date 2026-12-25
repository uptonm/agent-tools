# Access that follows the task

An idea (UPT-301). Nothing here is decided or gets built from this page. Mike, December 25, 2026, on "multiple tiers of workers" and "short term access":

> "I wouldn't want an engineer working on a pr to adjust my dns, but if the task was to add a subdomain I would"

## In short

**One kind of worker, and each task says what it needs beyond everyday work.** No fixed admin identities. The narrow identity is made for one run and ends with it.

- **Simple to understand:** it's your sentence.
- **Simple to build:** a need is a list of tools that exist. A fixed "DNS admin" would be a second system next to presets, and one that a misled worker can wait for.

## How it looks to you

Presets stay, and say what everyday work is. New:

1. **"Needs" on a task,** next to its text in "Start this plan?", such as "Needs: add DNS records on uptonm.dev". Whoever writes the task proposes it. Your one yes covers both, until one of them changes.
2. **"Allow for this task" in Approvals,** between Approve and Always allow, for a worker that needs more in the middle. Without a task, as for Claude in a chat: "Allow for an hour".
3. **"Open right now" on Tasks:** what each run has beyond everyday, until when, and End.
4. **A mark on some tools: "Only for a task".** No preset and no agent can have such a tool, and its request has no Always allow. So nothing strong is ever permanent.

So a tier is a preset, that mark, and the rule that only your yes hands out a need.

## The rules, and where they break

A run gets everyday access plus its task's needs. Its second reader gets none.

| Rule | Where it breaks, and what holds |
| --- | --- |
| It ends with the run, or after a fixed time | A run that asks you can wait a day. Its extra access sleeps until you answer |
| A task that a worker adds has no needs without your yes | It still starts by itself in your plan, as everyday work |
| Nobody gets more through another | An agent that may write to a worker could steer one that has DNS. So only you write to a run with needs |
| "Never two strong ones in one task" | Breaks on your example: a subdomain needs DNS, and often Vercel. Better: each need is narrow, and the card counts them |

**As narrow as the task: a limit on where, never on what.** "Add, not change or delete" is three tools already. A zone is new, because today a tool never decides by what's in a call. One exception: a need can name the place, such as one zone or one repo, matched exactly. Names and values, such as "only `status.`", take patterns, which go wrong.

## The walls

Workers share one user on T3 Code's machine, and T3 Code can't start one as another user. So a worker on a pull request could read the sign-in of the one that adds your subdomain, and use it while that run lasts.

| Way | Doesn't stop | You do |
| --- | --- | --- |
| **Alone in time:** a run with needs is the only worker there | What an earlier worker left on the disk to wait for one | Nothing |
| **A second machine on Boris,** only for such runs | What one such run leaves for the next | Set it up once, and sign in there every 30 days |
| **A fresh machine for each run** | | Nothing, once Boris makes fresh machines |

My pick: alone in time first, and the second machine, about 6 GB as a guess, with the first tool that can break something.

## Both sides of a scope

Our settings limit what a run may call. The key behind them often opens more.

| Service | A key for one run | Ends by itself | Without you |
| --- | --- | --- | --- |
| GitHub | One repo, picked permissions ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)) | After an hour | Yes |
| Cloudflare | One zone and "DNS Write" ([docs](https://developers.cloudflare.com/fundamentals/api/how-to/create-via-api/)). No "add only" | Yes | After you make one token that makes tokens, the strongest key there |
| Vercel, Neon, Clerk | None narrower than a project ([Vercel](https://vercel.com/docs/integrations/install-an-integration/manage-integrations-reference), [Neon](https://neon.com/docs/manage/api-keys)). Clerk's one key does everything | No | |

So GitHub and Cloudflare hold the line with us. For the rest, and for "add only", only our code does.

## Three things that end

- **A sign-in,** with its run or after a fixed time, whichever is first.
- **More for a while:** an agent keeps its identity and gets one tool for a task or an hour. Then the old setting is back by itself. **The hour needs no tasks and no walls, so it can be built first, alone.**
- **A key at the service:** see the table.

A call that runs when the time is up finishes. The next is refused. More time is a new request.

## When a worker is talked into something

A worker with that need reads a stranger's text. It can't change or delete a record, or touch another zone. It can add a wrong one: a name of yours that points at a stranger's server. So such tools start on Ask, and you see the exact record first.

**What may then exist,** each "Only for a task" and on Ask: the rule for `main`, deleting DNS records, live settings on Vercel, Clerk's Production, the live database. Still yours alone: your sign-in, Approvals, handing out needs, and every key that makes keys.

## Your subdomain, drawn

```mermaid
sequenceDiagram
    actor Mike
    participant Q as Queue
    participant A as Worker on ENG-20
    participant B as Worker on ENG-21
    participant R as Second reader
    participant C as Cloudflare

    Mike->>Q: Yes to the plan. ENG-21 needs to add DNS records on uptonm.dev
    Q->>A: Start, with everyday access
    A->>Q: Pull request
    Q->>R: Read it
    R->>Q: Fine
    Q->>Q: Merge ENG-20
    Note over Q,B: ENG-21 waits until no other worker runs there
    Q->>B: Start, with everyday access and the tool that adds a DNS record, on uptonm.dev
    B->>Q: Add status.uptonm.dev
    Q->>Mike: This exact record?
    Mike->>Q: Approve
    Q->>C: Add it, with a key for that zone that ends
    B->>Q: Pull request, done
    Note over Q,B: The run ends. Its sign-in and the key are gone
    Q->>R: Read it, with everyday access and no DNS
    R->>Q: Fine
    Q->>Q: Merge ENG-21
```

## For whoever builds it

**It builds on the sign-ins of step 5,** and takes nothing of them back: an Allow always makes a new agent, a sign-in only ever loses rights, and a tool learns who calls.

**The pieces, in the order in which each is worth something alone:**

1. **"Allow for an hour".** A table of its own for what an agent has for a while: the agent, the tool, the end, and the request it came from. The check of what an agent may call looks there after the settings. Never a date on a setting itself: that row holds the old setting, which has to come back. With it, the list and End.
2. **A sign-in for each run,** after step 5. The queue's start makes one agent for the run, with the everyday preset. It ends with the run. A report then belongs to its run's own sign-in, so two workers can't mix up their plans.
3. **Needs.** A line in the task's text that the queue reads, part of what the yes is tied to. The run's agent gets those tools too, and "Allow for this task" adds to the same run.
4. **The mark "Only for a task"** on a tool, next to what says today that a tool needs care.
5. **The place.** A tool says which of its inputs is its place. A need names tool and place.
6. **Narrow keys.** GitHub first: our tokens are narrowed to a repo and permissions already. Cloudflare needs a second way to sign in, with a token, next to the one we have.
7. **The walls,** as above.

**Not known:**

- Whether T3 Code can give one thread something that the others there can't read. Without that, a run's sign-in only reaches its worker safely when it's alone.
- Whether Cloudflare's sign-in that we use today can be limited to one zone.
- How much memory Boris has free, and what a fresh machine does to T3 Code's sign-in.
- Whether an hour is the right time, and what the fixed time for a run should be.
