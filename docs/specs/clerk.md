# Clerk

**Not built yet, and not agreed yet.** A draft from December 25, 2026, not tried with a key. [The notes for builders](../clerk-connector.md) say how it's made.

Clerk signs people in to your sites. With this, agents can see why a sign-in failed and who signed up, clear away test users, and invite somebody.

**Clerk also signs you in to Agent Tools, and that protects every approval.** So it comes in two steps:

1. **Development,** where only tests sign in. After your yes.
2. **Production,** with real people. Only once Agent Tools refuses a sign-in that somebody else made in your name, which is being fixed now, and once [the CLI has identities](cli-identities.md).

## What it takes off you

| Today | With it | Step |
| --- | --- | --- |
| A test leaves a user behind, and you delete it | The runner that made it deletes it | 1 |
| A runner builds a sign-in and asks you what Clerk says | It reads at which step it failed, and why | 1 |
| Somebody can't get in, and you search Clerk's log | The agent searches it | 2 |
| You look up who signed up, or invite somebody | You ask an agent, and tap yes to an invitation | 2 |

New Clerk apps, their keys, and how people sign in stay yours.

## The eight tools

| Reads | What the agent gets | Step |
| --- | --- | --- |
| `clerk_list_users` | Who signed up, and how many | 1 |
| `clerk_get_user` | One person, and how they sign in | 1 |
| `clerk_list_sign_ins` | Sign-ins and sign-ups, and how each ended | 1 |
| `clerk_get_sign_in` | One of them, step by step, and why it failed | 1 |
| `clerk_list_invitations` | Who was invited, and who came | 2 |
| **Writes** | **What it does** | |
| `clerk_delete_test_user` | Deletes a user, only in Development | 1 |
| `clerk_invite_user` | Has Clerk send one person an invitation | 2 |
| `clerk_revoke_invitation` | Takes back one that nobody has used | 2 |

- **For a new agent:** off in Standard, because it shows other people's names and addresses. In Builder, Reads on Allow and Writes on Ask.
- **Step 2 widens the Reads.** An agent that may read Development sees real people too, once you connect Production.
- **An invitation counts for every site that shares this sign-in.** The mail is Clerk's own, and the agent can't add a word.
- **Clerk's log is short:** one day on the free plan, seven on Pro.

## The key

**Clerk has no small key.** Whoever has one can do anything in its half of Clerk. The one for Development only reaches test users. The one for Production could sign in as you.

- **Our code knows twelve of Clerk's calls and can't send another.** None of them deletes anybody in Production.
- **The key stays on the site,** encrypted. No agent and no machine gets it.
- **It's a key of its own.** Delete it in Clerk at any time, and your sites go on.

To connect it, our page opens [Clerk's page for keys](https://dashboard.clerk.com/~/api-keys):

1. At the top, pick your app and Development.
2. Add a secret key, and name it Agent Tools.
3. Copy it right away, because Clerk shows it only once, and paste it.

Step 2 adds a field for Production. Our page refuses a key for the wrong half, and the one that this site uses itself. What Clerk has with smaller rights can't do all of this yet.

## What never becomes a tool

These don't exist, on no level:

| What | Why |
| --- | --- |
| **Signing in as somebody,** or ending their sign-in | An agent could be you, and approve its own requests |
| **How somebody signs in:** passwords, second steps, passkeys, addresses, phones, merging two users | It could put its own address on your user |
| **How Clerk is set:** domains, allowed sites, company sign-ins, who may sign up | It could open your sign-in, or break it for every site |
| **Apps that sign in through Clerk** | Your agents are among them |
| **Keys and tokens,** also a person's at Google | They're a way around all of this |
| **Notes and roles** that your sites keep on a person | They may say who's an admin |

The notes for builders name every call, and a test checks them. **A ninth tool, or anything that leaves this list, needs your yes.**

## What's refused

Also on Allow, and from a signed-in machine:

- **Deleting your own user, or inviting one of your addresses.** It knows you by your ID and your addresses. A test user of yours with another address could be deleted.
- **Every change, when it can't find out who you are.**
- **Showing the link in an invitation, the subject of a mail or a phone number.** The link signs somebody up, and a subject may hold a sign-in code.

## Not now

- **Deleting a real person's sign-in.** It's rare, can't be undone, and takes you a minute in Clerk.
- **Banning somebody.** That needs Clerk's Pro plan.
- **A second Clerk app.** Your sites share one.

## Not decided yet

1. **Do you turn off the two switches in Clerk that let somebody else sign in as you?** They're [User impersonation](https://clerk.com/docs/guides/users/impersonation), which is on by default, and the browser sessions under [Personal Agent Protocol](https://dashboard.clerk.com/~/agents/personal-agent-protocol). Claude's pick: both off, for all your sites.
2. **Should an approval need something that Clerk can't give,** such as a passkey that only Agent Tools knows? Then even a stolen Clerk key couldn't approve anything. Claude's pick: yes, but later, and this doesn't wait for it.
