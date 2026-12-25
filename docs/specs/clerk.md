# Clerk

**Not built yet, and not agreed yet.** This is a draft from December 25, 2026, for Mike to say yes to. What it says about Clerk comes from Clerk's public pages on that day. Nothing was tried with a key.

Clerk signs people in to your sites. With this connector, agents can see who signed up and why a sign-in failed, invite somebody, and clear away the users of a test.

**Clerk also signs you in to Agent Tools, and that's what protects every approval.** So most of this page is about what the connector can't do.

## What it takes off you

| Today | With it |
| --- | --- |
| Somebody can't sign in. You open Clerk, look through its log and tell the agent what it says | The agent reads the log itself, and says at which step it stopped and why |
| You look up who signed up | You ask any agent |
| You invite somebody by hand | The agent prepares it, and you tap yes |
| A test leaves a user behind, and you delete it | The runner that made it deletes it |
| A runner builds a sign-up and asks you whether it arrived | It looks in Development |

**What stays yours:** new Clerk apps, their keys and domains, and how people sign in. A runner that builds a new site still needs you for those.

A runner needs no tool to make a test user. In Development, it signs up on the site with [an address that Clerk keeps for tests](https://clerk.com/docs/guides/development/testing/test-emails-and-phones). No mail goes out, and the code is always the same.

## The tools

Nine: five that read, four that write.

| Reads | What the agent gets |
| --- | --- |
| `clerk_list_users` | Who signed up, newest first, and how many there are. Finds people by name or address |
| `clerk_get_user` | One person: name, addresses, how they sign in, when they last did, and whether they're locked out |
| `clerk_list_sign_ins` | Sign-ins and sign-ups with how each ended. Finds them by address, by person, or only the failed ones |
| `clerk_get_sign_in` | One of them, step by step, with Clerk's reason where it failed |
| `clerk_list_invitations` | Who was invited, and whether they came |

| Writes | What it does | Careful words |
| --- | --- | --- |
| `clerk_invite_user` | Has Clerk send one person an invitation. Production only | Lets somebody in |
| `clerk_revoke_invitation` | Takes back one that nobody has used. Production only | None |
| `clerk_delete_test_user` | Deletes a user in Development. It can't reach Production | Deletes |
| `clerk_delete_user` | Deletes a user in Production. It can't reach Development | Deletes for good |

- **Each Clerk app has two halves,** Development and Production, with different users. Reads say which half they looked at, and take Production when the agent doesn't say. When only one is connected, they take that one.
- **Deleting is two tools,** because a setting belongs to a tool. So you can put the one for tests on Allow and leave the other on Ask.
- **A request to delete shows who it is:** name, address, when they signed up and when they were last there. It also says that the person loses their sign-in on every site that shares this Clerk app, and that what those sites saved about them stays there.
- **An invitation is one address at a time.** The mail is Clerk's own, and the agent can't add a word to it. The request says that it counts for every site that shares this sign-in.
- **Taking an invitation back doesn't lock anybody out.** If sign-up is open, the person can still sign up. The tool says so.
- **Clerk's log is short:** one day on its free plan, seven on Pro, thirty on Business. The tools say how far back they could look, and when Clerk only searched a part. An empty answer never reads as "nothing happened".

**For a new agent:** off in Standard, because it shows other people's names and addresses. In Builder, Reads on Allow and Writes on Ask. Next to Reads stands "who signed up, with their addresses".

**On a signed-in machine none of these settings count,** as with every connector: whatever runs there is you, until [the CLI has identities](cli-identities.md). So an agent on Boris could delete a user in Production without your yes. What's refused below is refused there too.

## The key

**Clerk has no small key.** A secret key can do everything in its half: delete anyone, change any password, and sign in as anyone.

| Key | What somebody could do with it |
| --- | --- |
| **Development** | Anything to test users. It doesn't get them into Agent Tools, which only takes sign-ins from Production |
| **Production** | Sign in as you, to Agent Tools and to your other sites, and approve anything |

The site already has a Production key of its own, so somebody who breaks into the site gains little from a second one. **What's new is that agents call code that holds such a key.** A mistake in that code would be the danger, so there's little of it:

- **The code knows twelve of Clerk's calls, and no others.** No tool sends a call that an agent makes up. A test holds that list, and fails when somebody adds one.
- **The key stays on the site,** encrypted like the others. No machine and no agent gets it.
- **It's a key of its own, never the site's.** You can delete it in Clerk at any time, and your sites go on.

### How you connect it

Clerk's page for [API keys](https://dashboard.clerk.com/~/api-keys) opens from the Connectors page. Then, once for each half that you want:

1. At the top, pick the app, and Production or Development.
2. Add a secret key and name it Agent Tools.
3. Copy it right away, because Clerk shows it only once, and paste it here.

There's one field for each key, and one is enough. The page tries a key before it saves it, and then shows which app it belongs to. It refuses:

- the very key that this site uses. It can't know the keys of your other sites
- a Development key in the field for Production, and the other way around
- a publishable key, which is the other kind on that page

### What else Clerk has

| | Why not now |
| --- | --- |
| [**Its own server for agents**](https://clerk.com/docs/guides/ai/mcp/clerk-mcp-server), with a sign-in and smaller rights | None of its tools deletes, invites, or says why a sign-in failed. One of its rights changes how people sign in. The pages we read name no price |
| [**Its Platform API**](https://clerk.com/docs/reference/platform-api), with keys that have smaller rights | A closed test that you ask to join. It has no invitations. It can also hand out the secret keys of your apps, and doesn't say which right that takes |

**We switch when** one of them is open to everybody, can do what the nine tools do, works for one app alone, and can't hand out secret keys. The tools keep their names then, so agents notice nothing.

## What must never be a tool

Not on Off, not on Ask: these don't exist. Each one is a way to become you, to change how you sign in, or to get a key.

| What | Why |
| --- | --- |
| **Signing in as somebody:** tokens for it, impersonation, agent sessions, making, renewing or copying a session, and Clerk's tokens that skip its check for bots | An agent could be you, and approve its own requests |
| **Passwords, second steps, passkeys, backup codes, trusted devices,** and checking whether a password or code is right | It could change your lock, or try keys on it |
| **Email addresses, phones and connected accounts** of anyone | Whoever gets the code or the link gets in. An agent could give your user an address that it can read |
| **Merging two users** | It moves one user's addresses, passkeys and second step to the other, and can't be undone |
| **Sessions of anyone:** listing or ending them | Ending yours signs you out everywhere. Nothing on this page needs it |
| **The link in an invitation** | Whoever opens it is that person. So no tool shows it, or says where it leads. None invites somebody who's there already, or invites without a mail |
| **A person's token at Google** or another service | It opens their account there |
| **Company sign-ins** (SAML, directories), and who may skip them | Another service could then say who you are |
| **Notes that sites keep on a user or an invitation** (metadata) | A site may read from them who's an admin. They aren't shown either |
| **Changing how the Clerk app is set:** sign-in ways, allowed sites, test mode, restrictions, lists of who may sign up, domains, where a sign-in returns to, mail texts, webhooks | One of these can open your sign-in or break it for every site |
| **Apps that sign in through Clerk,** and their secrets | Your agents are among them |
| **Keys of every kind** | A second key is a way around all of this |

**What isn't in the list of nine doesn't exist either.** A new tool here needs your yes first, also when it only reads.

## What's refused in code

Also on Allow, and also from a signed-in machine:

- **Every change to your own user, and an invitation to one of your addresses.** Agent Tools knows your ID in the app that signs you in. Anywhere else, a user counts as you when they have one of your addresses, confirmed or not, or a connected account with one.
- **Every Write, when Agent Tools can't find out who you are.**
- **Anything but an exact ID, to delete a user or take an invitation back.** With a name or an address, it could be somebody else by the time you say yes.
- **More of an answer than was asked for.** Each tool names the fields that it shows, and drops the rest. What it never shows: the subject of a mail, because a sign-in code may stand in it, addresses that a sign-in returns to, invitation links, notes, phone numbers and where somebody's device is on the internet.

**What this can't catch:** a user of yours in Development, or in another Clerk app, with an address that Agent Tools doesn't know. That one could be deleted. In the app that signs you in, you're always known by your ID.

## First: a gap on our own side

**Agent Tools takes a sign-in that isn't really yours.** Clerk marks two kinds: one where another person signs in as you, and one where an agent does. `requireOwner` in `apps/mcp/auth/clerk.ts` looks at which site a sign-in is for and whose it is, and not at these marks. So today either would count as you, on every page and in Approvals. That's from reading the code. Nobody has tried it.

How could somebody get one?

- **With a Clerk key, or from your Clerk dashboard.** Then you have bigger worries.
- **With one switch in Clerk, and no key.** Under [Personal Agent Protocol](https://clerk.com/docs/guides/ai/personal-agent-protocol), Clerk lets an agent that you approved on its page open a browser that's signed in as you. The switch counts for the whole Clerk app, so turning it on for another site could open Agent Tools too. We didn't look whether it's on.

So this is worth doing even if you say no to the rest, and it comes first:

- A sign-in with one of the marks opens no page, answers no approval and signs in no machine.
- **It doesn't make the key harmless.** With the key, there's also a way to sign in as you that has no mark, as far as Clerk's pages say. Only the list of calls protects against that one.

## How to tell that it's done

With a pretend Clerk, in tests:

- The list of calls is exactly the one below. One more makes a test fail.
- Deleting you fails by your ID, and by an address of yours in another app. It also fails when nobody can say who you are.
- A mail with a code in its subject, an invitation with a link and a user with notes: none of that is in any answer.
- The tool for Development never uses the Production key, and the other way around.

For real, with you, once:

1. You connect Development. An agent signs up a test user on one of your sites there, finds it, and deletes it.
2. You connect Production. An agent says who signed up last, and explains a sign-in that you let fail on purpose.
3. An agent asks to delete your user, and is refused before you're asked.
4. Clerk's log shows your new key as the one that did it.

## The tasks

Each is one pull request.

| | Task | Done when | After |
| --- | --- | --- | --- |
| 1 | **Refuse the two marked kinds of sign-in** | A test signs in with each mark, and gets no page, no approval and no machine. Without one, all works as before | |
| 2 | **Connect Clerk,** with the two tools for users | Both fields, the three refusals of a key, the list of calls with its test, the status, the setup page and Builder | 1 |
| 3 | **The two tools for sign-ins** | A failed one says its step and reason. Also for an address that has no user. The answers say how far back they looked | 2 |
| 4 | **Know who you are at Clerk,** and the two tools that delete | Every refusal above that's about you, on Allow and from a machine | 2 |
| 5 | **The three tools for invitations** | No link in any answer. Your own addresses are refused | 4 |

Tasks 1, 2, 4 and 5 decide who gets in or who may do what, or handle keys. So they get the deep security review, and tests that break them on purpose.

## Not decided yet

- **Whether Production gets connected at all.** Claude's pick: yes, once task 1 is live. Who signed up and why somebody can't get in is only there. With Development alone, runners can still clear up after their tests, at almost no risk.
- **Whether you have a second Clerk app.** Your sites share one, so this is made for one. For more, each app would get a name and its own two keys, and the tools would ask which one. That's a sixth task, only when you need it: a connector can't hold a list of keys today.
- **Which plan you have at Clerk.** On the free one, a sign-in that failed two days ago is gone from the log.
- **Two switches in Clerk's dashboard,** for Production. Claude's pick is off for both. [User impersonation](https://clerk.com/docs/guides/users/impersonation) is on unless you turned it off, and lets somebody with a key or your dashboard sign in as you. The browser sessions of [Personal Agent Protocol](https://dashboard.clerk.com/~/agents/personal-agent-protocol) should at least stay off until task 1 is live.
- **Whether an approval should need something that Clerk can't give,** such as a passkey that only Agent Tools knows. Then not even a Clerk key could approve anything. That's an idea of its own, and bigger than this page.

## For whoever builds it

- **The calls,** all at `https://api.clerk.com/v1`, which is fixed and no setting:

| Call | For |
| --- | --- |
| `GET /instance`, `GET /domains` | Which app and which half a key belongs to |
| `GET /users`, `GET /users/count`, `GET /users/{id}` | The tools for users, and the check before a delete |
| `DELETE /users/{id}` | The two tools that delete |
| `GET /logs`, `GET /logs/groups/{id}/events`, `GET /logs/{id}` | The tools for sign-ins |
| `GET /invitations`, `POST /invitations`, `POST /invitations/{id}/revoke` | The tools for invitations |

- **An invitation is sent with the address alone.** No `redirect_url`: the page there gets the ticket. No `ignore_existing`, `notify` or `public_metadata`.
- **An ID has to have Clerk's form,** such as `user_` with letters and digits, before it goes into an address. `pathPart` does the rest.
- **Who the owner is** comes from the hosted app, like `ownHosts()`: both IDs from the settings, and the addresses of the owner's user, read with the site's own key at each call. Whether a pasted key is the site's own is also answered there. The connector never gets that key.
- **`GET /logs` finds an address only when a user has it.** For one that has none, look for the failed ones by the address in their details, with `payload_filter`.
- **A list of events comes without details** unless `payload_fields` names them, which needs a `type`. `GET /logs/{id}` gives all of them. Either way, show only the fields that the tool names, and never a mail's `subject` or a `redirect_url`.
- **Clerk doesn't allow copying its log away.** One page for each call, and nothing of it is saved.
- **The site shares Clerk's limit on calls** with this connector when both are in the same half. After a 429, wait as long as Clerk says, and don't ask again before.
- **For task 1:** the marks are `act` and `agt` in `sessionClaims`. Clerk explains them under [session tokens](https://clerk.com/docs/guides/sessions/session-tokens) and [agent sessions](https://clerk.com/docs/guides/ai/restrict-agent-sessions). `sessionCookies` in `tests/fake-clerk.ts` needs a way to set them.
- **`access` is `"off"`,** `runsOn` is `"hosted"`, and the card says "Users, sign-ins and invitations."
