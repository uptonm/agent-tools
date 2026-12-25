# Clerk

**Not built yet, and not agreed yet.** A draft from December 25, 2026, not tried with a key. [The notes for builders](../clerk-connector.md) have the details.

Clerk signs people in to your sites. You want as many tools as possible for every connector, also when they're off. So this has nearly everything that Clerk's API can do.

**Clerk also signs you in to Agent Tools, and that protects every approval.** So its two halves are apart, each with its own key, tools and settings:

| | Development | Production |
| --- | --- | --- |
| Who's in it | Test users | Real people, and you |
| What exists | 259 of Clerk's 271 calls | 237 of them |
| For agents | Everyday tools on in Builder | Off for every agent |
| When | After your yes | Later: see [Production](#production) |

## What it takes off you

| Today | With it |
| --- | --- |
| A runner can't try a page behind a sign-in | It makes a test user, and opens the page as them |
| A test leaves users behind, and you delete them | The runner deletes them |
| A runner asks you what Clerk says | It reads at which step a sign-in failed, and why |
| Somebody real can't get in, and you search Clerk | An agent searches, once you turn that on |

## Development

Agents can make, change, ban and delete test users, with their addresses, passwords, passkeys and second steps. They can sign in as one. They can also change who may sign up, organizations, billing, settings, return addresses, token templates and webhooks.

- **In Builder,** the everyday tools run without asking: looking, making and deleting test users, and signing in as one. The rest is Off until you turn it on.
- **Your own user there stays out.** No tool changes it or signs in as it.
- **Only Clerk's test addresses work.** Clerk sends real mail from Development too, so an agent could otherwise write to strangers.
- **It can't reach Agent Tools,** which only takes sign-ins from Production.
- **If a site with real people still uses Development,** don't connect it.

## Production

**It comes later,** when two things are live: Agent Tools refuses a sign-in that somebody else made in your name, and [the CLI has identities](cli-identities.md). Before that, Off doesn't hold on your machines.

- **Every tool is Off for every agent,** also in every preset. Connecting it changes nothing by itself.
- **Reads** can be Off, Ask or Allow, like everywhere.
- **Changes can only be Off or Ask.** There's no Allow, so each one waits for you.
- **Each change has careful words,** such as "Lets somebody in", "Deletes for good" or "Signs everybody out".

### What doesn't exist there, not even Off

Asking you isn't enough for these. One yes would last, or the request couldn't show you what you say yes to.

| What | Why |
| --- | --- |
| **Signing in as somebody** | Whoever has that sign-in is that person, and never asks again |
| **Letting another service say who somebody is** | From then on, it could say that somebody is you |
| **Sending sign-ins to another address** | Every later one may pass through it, yours too |
| **Webhooks' page, and the text of Clerk's mails** | Webhooks get the codes from your sign-in mails. One wrong link in a mail is easy to miss |
| **Calls that only hand out a key** | Nobody is shown a key |

An agent also can't pick a password or a second step for somebody. It could then sign in as them.

## The key

**Clerk has no small key.** Whoever has one can do anything in its half. The one for Production could sign in as you.

- **The key stays on the site,** encrypted. No agent and no machine gets it.
- **It's a key of its own.** Delete it in Clerk at any time, and your sites go on.

To connect it, our page opens [Clerk's page for keys](https://dashboard.clerk.com/~/api-keys):

1. At the top, pick your app and Development.
2. Add a secret key, and name it Agent Tools.
3. Copy it right away, because Clerk shows it only once, and paste it.

Our page refuses a key for the wrong half, and the one that this site uses itself.

## What's refused in both halves

Also from a signed-in machine, and whatever a tool is set to:

- **Every change to your own user,** or with one of your addresses in it. Agent Tools knows you by your ID and your addresses.
- **Every change, when it can't find out who you are.**
- **Changing the apps in Production that your agents sign in with.** One could take another's place.
- **Showing a key,** anybody's token at Google, or the subject of a mail, because a sign-in code may stand in it.

**What this can't hold:** in Development, settings and webhooks count for everybody. So an agent could get at your own user there in a roundabout way. That opens nothing at Agent Tools.

## Not decided yet

1. **Do you turn off the two switches in Clerk that let somebody else sign in as you?** They're [User impersonation](https://clerk.com/docs/guides/users/impersonation), which is on by default, and the browser sessions under [Personal Agent Protocol](https://dashboard.clerk.com/~/agents/personal-agent-protocol). Claude's pick: both off, for all your sites.
2. **Should an approval need something that Clerk can't give,** such as a passkey that only Agent Tools knows? Then even a stolen Clerk key couldn't approve anything. Claude's pick: yes, but later, and this doesn't wait for it.
