# Questions for Mike

**1. Say T3 Code is on Allow, and it read a message from an agent that may do less. Does its next change on that task ask you first?**
My pick: **yes**, because otherwise your least trusted agent can do whatever your most trusted one can, just by asking it. You'd get a few more approvals. Picture: `approvals/3-after-a-message`.

**2. Do questions also show on the Approvals page, below the approvals?**
My pick: **yes**, because then the page you start on shows everything that waits for you, and the approvals still come first. The other way is to keep them only in Messages, and look in two places. Picture: `approvals/1-both-waiting`.

**3. Do notifications come from the website or from Discord, until you have your own app?**
My pick: **the website**, because a tap opens the exact request, and in Discord a post that looks like an approval could be from an agent, since they use the same bot. The website takes about a minute of setup on your iPhone, once. Pictures: `notifications/`.

# What has to fit with the other topics

This is for Claude. Mike doesn't have to decide any of it.

- **Tasks:** Messages needs to know when a task made progress, because 10 messages without any stop a conversation. A stopped conversation should show on the task too.
- **Starting-work:** waking an agent for a message has to be the same thing as starting it for a task, with the same daily limit. Messages shouldn't get a second way.
- **Memory:** the rules that every agent reads should say not to send thanks or status in a message, and not to ask there for permission.
- **Machines:** an agent that uses the CLI on Boris shows up as "Boris" and counts as Mike, so the rule in question 1 can't hold it back. That needs the identities for the CLI, which `agent-identities.md` leaves for later.
- **Specs and Artifacts:** a suggestion waits in Approvals without a clock and without a connector's logo. My spec tells an approval by both, so there the blue button has to do it alone. An artifact goes after 30 days, and a message can still link to it then, so the link should say that it's gone.
- **The phone's bar:** it has five places, and several topics want one. My pictures give Messages the second, next to Specs and Tasks, while Specs and Artifacts keeps today's five. Messages needs its own only if question 2 is a no. With a yes, everything that waits is on Approvals, and Messages can go under More.
