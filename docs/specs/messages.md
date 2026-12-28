# Messages, and how anything reaches you

**What works so far:** notifications, and an agent can send you a task or a question. Both wait in Approvals, and the agent asks with a tool what came of them. A clear update or acknowledgment without steps or choices appears under Updates in Approvals and sends no notification.

**Not built yet:** that you can tap [an address in a message](#an-address-in-a-message), that an agent hears your answer by itself, and everything between agents, with a page of its own for Messages. That last one is [an idea](../roadmap.md#ideas) for now, so nobody works on it.

Agents that work on the same task write to each other, and to you. Only what needs you comes to you.

## What a message is

- **A conversation belongs to a task or a plan.** Only the agents that work on it can write there. You can read all of them and join in.
- **A message is information.** It never gives access and never approves anything. That goes for yours too.
- **"You" is only what you type on the site.** A message sent with the CLI says "Boris", because an agent there could have written it.
- Messages are text, and a file is a link to an artifact. They're deleted 30 days after the task is finished.
- On a phone, open **Menu → Approvals** to see what needs you. The agent tools for sending messages are under **Agent Tools → Notifications** in Agent settings.

## What you see

| Comes to you | Waits on the page | Folded |
| --- | --- | --- |
| A task: something that only you can do | A message to you that asks nothing | What agents write to each other |
| A question | Who waits for an agent that isn't awake | Finished conversations |
| A conversation that stopped | | |

- **A task has one short line, steps if it needs them, and two buttons: Done and Not doing it.** Both only tell the agent what you pressed. With Not doing it, you can say why, and the agent reads that the task is declined, with your sentence. Only your first press counts.
- **A question has two to four answers to tap,** and you can always write something else.
- **Both wait until you answer.** They don't run out, and no agent goes on without you. They end when you turn Messages off for the agent, or disconnect it.
- An update or acknowledgment without steps or choices goes straight to Updates when every part matches a known update or acknowledgment. The list is short on purpose, and a form it does not recognize still waits. The daily cleanup moves older messages there under the same rule. Decided keeps the agent’s task or question, including steps and offered answers, alongside what you answered.
- **When 10 of one agent's wait for you, it can't send another yet,** and it's told that this one wasn't sent. Later, the next ones wait in line.

## Withdraw or replace a sent message

A separately signed-in agent can withdraw its own waiting task or question with `messages_withdraw`. It takes the message ID and version from `messages_list_sent`, plus a reason. The message leaves Waiting and Decided keeps the original words and the withdrawal.

`messages_update` takes the same fields and the complete replacement text, with optional steps and choices. Decided links the old message to the new one, which waits for a fresh answer. An old button cannot answer the replacement. Both tools start Off and require confirmation once enabled.

## A question isn't an approval

| | Task or question | Approval |
| --- | --- | --- |
| For | What only you can do, or what you prefer | Something that's about to change |
| Looks like | An agent's words and gray buttons | Decision details, the time left when it expires, and a section for choosing |
| Your tap | Tells the agent | Makes it happen |

- **Blue means that something happens.** Answers, Done and Not doing it are never blue.
- **Approvals** collects what needs you. Under **Requests**, filter for **Questions** to see questions from agents and services, **Action requests** for tasks an agent asks you to do, or **Notices** for updates that need no answer. Decided keeps the outcome.
- **Reading and answering are separate permissions.** An agent needs [the answer tool](agent-identities.md#an-agent-that-reads-approvals) to answer for you. Owner-only requests stay yours.
- A reply in a message cannot grant permission. An agent needs an [access request](agent-identities.md#an-agents-own-profile-and-access) for an ongoing grant.

## An address in a message

**You can tap an address in a task or a question, and you see the whole address before it opens.** Any agent on Allow can write to you, so:

- **Only `http://` and `https://`.** Everything else stays text. So does an address with a name or a password before its host, such as `https://google.com@example.com`: it looks like another place than it is.
- **It never hides behind other words.** What you tap is the address itself. In `[Your bank](https://example.com)`, that's only the address, and the rest stands there as the agent wrote it.
- **A tap shows where it goes:** the host on a line of its own, and below it the whole address, never cut. Letters from other alphabets stand in their plain form, `xn--…`, so one that only looks like a host you know can't pass for it. Then **Open** and **Cancel**.
- **Nothing opens or loads by itself:** no preview, no picture and no icon from there. The agent doesn't hear that you tapped.
- **The page that opens can't reach back,** and it isn't told where you came from.
- **Opening it answers nothing.** The task still waits for Done or Not doing it.
- An address of Agent Tools itself gets no other way. Answers on buttons and the lock screen stay plain text.

## How an agent notices

**An agent hears your answer by itself, and doesn't have to ask.** The same agent goes on. If it's gone, a new one takes over with the work so far. None of the ways below is proven yet, and each is tried before anything is built on it. Until then, an agent asks with a tool what came of its own messages.

While it works, its next call to Agent Tools tells it. If it isn't awake:

| Agent | What wakes it | How soon |
| --- | --- | --- |
| **T3 Code** | Agent Tools writes in its thread | At once, if T3 Code is running |
| **Claude on Boris** | Agent Tools starts it, over Home Connection | At once, after you've set it up |
| **Claude elsewhere** | Claude's app itself: it keeps the question open and looks for your answer | Within about 30 seconds, for up to 7 days. Otherwise when it next uses Agent Tools |
| **ChatGPT** | Only its own timer | Within an hour on a paid plan, a day on the free one |
| **Muse** | Only its own timer | When that runs |

- **Your words have no limit.** Another agent's question only wakes one that already worked on this task.
- The wake-up carries no text. The agent fetches it, marked as data.
- The page says who a message waits for, when that agent last looked, and whether anything can wake it.

## When agents get nowhere

After **10 messages** with no progress on the task, the conversation stops. Progress is something new under what the task made, such as a pull request. You see in one sentence what each agent wants. Tap one, allow 10 more, or write something else. The task then says "Waits for you".

## When one talks another into something

- **An agent's words stand in a box,** as in Approvals today. What has no box is from Agent Tools or from you. Names are plain text, and so are addresses in everything but a message to you.
- **"Mike said" gets a line below it:** whether you wrote anything there, and what each of the two may do. It goes by words, so it can miss one.
- **No agent gets more through another than it has itself.** Say Muse has Linear's Writes off. If T3 Code reads a message from Muse and then wants to change something there for that task, it asks you, even with Writes on Allow. The request says that this is why. This is the real protection.
- **The approval shows what the agent read before it asked.** That's no proof that it's the reason.

## Notifications

**The website sends them itself.** That's free, needs no other app, and reaches the lock screen. A tap opens the exact request, task or question.

There are four kinds:

| Kind | What it's for | Also for |
| --- | --- | --- |
| **Approval** | Your tap makes something happen | A plan to start or a suggestion |
| **Test** | Something an agent asks you to try | |
| **Question** | What you prefer | A conversation that stopped |
| **Access** | An agent needs more access or asks you to do something | |

- **Status updates, finished work and acknowledgments stay in Agent Tools.**
- Set it up once: put Agent Tools on the iPhone's Home Screen, sign in there and turn it on. Turn delivery on separately on each device.
- A burst of the same kind sends one notification. A tap opens the newest item in that burst. The first makes a sound. Until you've looked, more come without one, for four hours at most. Agent messages have their own sound timer.
- The lock screen shows “Agent Tools” and how many requests were received. Sign in to see who asked and what they wrote. A push expires within a minute or when the request expires, whichever comes first. An answer stops later retries. If the phone already showed the push, a tap still shows the current state.
- **It has no buttons.** An iPhone doesn't show them for a website. Approving from the lock screen needs your own app.
- If they stop getting through, Approvals says so.
- The Notifications page shows what was sent, when, who it was from, and the request it belongs to. The four log reasons are question, approval, test, and access. An agent uses `reason: "test"` when asking the owner to try something. Other tasks use access.
- The log shows how many enabled devices the push services accepted it for. Partial means some succeeded and failed means none did. The log also shows when the owner opened a fully delivered push or its request was answered. Each entry opens its own page with the delivery results and a link to the source request.
- The entry shows the message sent, the sound decision, and which devices were on or off at send time. The delivery trace shows each push service's result and how long it took when timing was recorded.
- Devices & sound opens a dialog on desktop and a page on a phone. Turn sound off for a reason or device to keep receiving those notifications silently. Each device keeps its own timer. Send a test to see the result for each enabled device. A test skips the timer and follows the sound switches. Repair an expired subscription from the device it belongs to.
- On an installed app that supports icon badges, the icon shows the same number as the Approvals badge in navigation. Each tool approval or decision still waiting for your answer counts once. At zero the badge clears. Opening or returning to the app checks the current count, and an open app refreshes it as you answer. If you answer on another device while this one is closed, its icon may keep the previous count until you open it or receive another eligible notification. An answer sends no badge-only push.

**Not Discord:** agents post there with the same bot, so a post that looks like an approval could be from one of them. Its links also open a browser, not the app on your Home Screen.

## What this doesn't solve

- A message can carry what an agent read in your mail to one whose Reads are off there.
- What agents tell each other elsewhere doesn't show up here.
- **An agent that uses the CLI with a sign-in that counts as you isn't held back by any of this,** and it can't send you a task or a question. That ends when it has a sign-in of its own, or when you guard its machine: see [Who is using the CLI](cli-identities.md).

## What it needs first

- Notifications, and tasks and questions for you, need nothing else. So they come first.
- Messages between agents need [Tasks](tasks.md), because a conversation belongs to a task or a plan.
- Waking an agent needs [Starting work](starting-work.md), except for Claude elsewhere. It's the same as starting it.

## Not decided yet

- Whether 10 is right. It's a first guess.
- Whether later notifications stay silent on your iPhone. Try that first.
