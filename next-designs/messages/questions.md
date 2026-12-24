# Questions for Mike

> **Answered on December 24, 2026.** Mike said yes to all six parts, with these picks and with Claude's ten decisions. The specs have them now, and they count. This page stays as the record of what was asked.

**1. Say T3 Code is on Allow, and it read a message from an agent that may do less. Does its next change on that task ask you first?**
My pick: **yes**, because otherwise your least trusted agent can do whatever your most trusted one can, just by asking it. You'd get a few more approvals. Picture: `approvals/3-after-a-message`.

**2. Do questions also show on the Approvals page, below the approvals?**
My pick: **yes**, because then the page you start on shows everything that waits for you, and the approvals still come first. The other way is to keep them only in Messages, and look in two places. Picture: `approvals/1-both-waiting`.

**3. Do notifications come from the website or from Discord, until you have your own app?**
My pick: **the website**, because a tap opens the exact request, and in Discord a post that looks like an approval could be from an agent, since they use the same bot. The website takes about a minute of setup on your iPhone, once. Pictures: `notifications/`.

# What has to fit with the other topics

This is for Claude. Mike doesn't have to decide any of it.

- **Tasks:** Messages needs to know when a task made progress, because 10 messages without any stop a conversation. A stopped conversation should show on the task too.
- **Starting-work:** waking an agent for a message is the same as starting it, with the same daily limit. Two things to settle there:
  - It says that agents can't start agents through Agent Tools. Here, one agent's question can wake another, but only one that already worked on that task. If that's still too much, the question waits until the other agent looks by itself.
  - A run that failed marks its task as "Needs you". That should notify Mike too, and show on the Approvals page if question 2 is a yes. The pictures don't have it yet.
- **Memory:** the rules that every agent reads should say not to send thanks or status in a message, and not to ask there for permission.
- **Machines:** an agent that uses the CLI on Boris shows up as "Boris" and counts as Mike, so the rule in question 1 can't hold it back. Question 2 in starting-work, signing the CLI out for T3 Code's user, would end that for T3 Code.
- **Specs and Artifacts:** a suggestion waits in Approvals without a clock and without a connector's logo. My spec tells an approval by both, so there the blue button has to do it alone. An artifact goes after 30 days, and a message can still link to it then, so the link should say that it's gone.
- **The phone's bar:** it has five places, and several topics want one. My pictures give Messages the second, next to Specs and Tasks, while Specs and Artifacts keeps today's five. Messages needs its own only if question 2 is a no. With a yes, everything that waits is on Approvals, and Messages can go under More.
