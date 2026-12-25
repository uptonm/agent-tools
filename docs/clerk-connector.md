# Building the Clerk connector

For Claude and the threads that build it. What it does and what it refuses is in [the spec](specs/clerk.md), which counts when the two differ. **Not built yet.**

This page has what's special about Clerk. How a tool is made from a service's own description, how thousands of them are shown and found, and what Mike sees when one asks, is in the spec for a tool for everything an API can do, on the branch `all-api-tools`. Where this page and that one say something about the same thing, that one counts, except for the lists here.

What this says about Clerk comes from its public pages and the description of its Backend API, version `2026-11-18`, read on December 25, 2026. Nothing was tried with a key. Correct this page when something turns out differently.

**Taking a call off a list of what doesn't exist needs Mike's yes.** So does a field that's left out, and a refusal. A pull request that changes one says so in its first line.

## Two halves, two parts

- **Each Clerk app has two halves,** Development and Production, with other users, settings and keys. A key only reaches its own half.
- **They're two parts of one connector,** as Gmail and Drive are at Google: `clerk/development` and `clerk/production`. Each has its own row, its own Reads and Writes, and its own tools, such as `clerk_development_list_users` and `clerk_production_list_users`. So a setting for one never reaches the other, and connecting Production gives nobody anything.
- **No tool takes the half as an input.** It's fixed in the tool, and the client refuses a key of the other half before it sends.

| | Development | Production |
| --- | --- | --- |
| Standard, and the other presets | Off | Off |
| Builder | Reads on Allow. Writes on Allow for the tools made by hand | Off |
| Writes can be set to | Off, Ask, Allow | **Off and Ask.** There's no Allow |
| `readsShow` | "test users" | "who signed up, with their addresses" |

- **Tools made from Clerk's description start Off everywhere,** in Development too, as that other spec says.
- **No Allow for a change in Production** has to be seen: the row shows two choices and not three. So what you see is still what happens. If the other spec has a way for this, use that one.

## The tasks

Each is one pull request. "Add a connector" in [AGENTS.md](../AGENTS.md#add-a-connector) says what every connector needs, and that isn't repeated here.

| | Task | Done when | After |
| --- | --- | --- | --- |
| 1 | **Connect Development,** with `list_users` and `get_user` | Both parts exist, and only Development has a field. It takes only a Development key. The lists below stand in the code with their test. The status, the setup page, Builder | |
| 2 | **`list_sign_ins` and `get_sign_in`** | A failed one says its step and Clerk's reason, also for an address that has no user. The answers say how far back they looked | 1 |
| 3 | **The owner stays out,** and `create_user`, `update_user`, `delete_user` | Every test under "The owner" holds, on Allow and from a machine. Only test addresses are taken | 1 |
| 4 | **`create_sign_in`** | A runner opens a page behind a sign-in as a test user. The link isn't in Activity | 3 |
| 5 | **The rest of Development,** from Clerk's description | Every call that isn't on a list has a tool. The tests of the lists, the owner and the answers run over all of them | 3, and the first service of the other spec |
| 6 | **Connect Production,** with the four tools that look, `list_invitations`, `invite_user` and `revoke_invitation` | A second field. Off in every preset, no Allow for changes, careful words on each change | 2, 3, and the condition |
| 7 | **The rest of Production,** from Clerk's description | As 5, with the longer list | 5, 6 |

The names in the table go behind `clerk_development_` and `clerk_production_`.

**The condition for 6 and 7:** on the live site, `requireOwner` refuses a session with `act` or `agt`, and the CLI has identities. Before that, Off doesn't hold on a signed-in machine. Until then both are blocked in Linear, so the queue doesn't start them.

All but 2 decide who gets in or who may do what, or handle keys. So they get the deep security review, and tests that break them on purpose.

## What doesn't exist

A path alone stands for every method, and for everything below it. With a method in front, it's that one call only.

### Not in Production

**The question for each line:** would "Off, and it asks him each time" be enough? It isn't when one yes gives something that lasts, or when the request can't show him what he says yes to.

| What | Calls | Why asking isn't enough |
| --- | --- | --- |
| **Signs in as somebody** | `POST /sign_in_tokens`, `POST /actor_tokens`, `POST /agents/tasks`, `POST /sessions`, `/sessions/{id}/refresh`, `/sessions/{id}/tokens` | The answer is the way in. Whoever holds it is that person and asks nobody any more. One from `/sign_in_tokens` has no mark, as far as Clerk's pages say, so our site couldn't tell |
| **Lets another service say who somebody is** | `POST /saml_connections`, `PATCH /saml_connections/{id}`, `POST /enterprise_connections`, `PATCH /enterprise_connections/{id}`, `POST /directories`, `PATCH /directories/{id}`, `POST /scim_directories`, `PATCH /scim_directories/{id}`, `POST /admin_portal_link_tokens` | One yes, and from then on Clerk [lets in whoever that service names](https://clerk.com/docs/guides/configure/auth-strategies/enterprise-connections/account-linking), without a code. A request only shows a domain and a certificate |
| **Sends sign-ins somewhere else** | `POST /domains`, `PATCH /domains/{id}`, `POST /instance/change_domain`, `PUT /beta_features/domain`, `POST /redirect_urls` | One yes, and every later sign-in may pass through that address, his too. A request can't show who's behind it |
| **Hands over the codes for signing in** | `POST /webhooks/svix_url`, `PUT /templates/{id}/{id}` | The link opens the page where webhooks are set, and [a webhook gets the code of every sign-in mail](https://clerk.com/docs/guides/development/troubleshooting/email-deliverability). A changed mail is a page of code, where one wrong link is easy to miss |
| **Hands out a key** | the list below, and `POST /testing_tokens` | No tool shows a key, and these calls have no other use |

### Not in Development either

| What | Calls | Why |
| --- | --- | --- |
| **Hands out a key** | `/users/{id}/oauth_access_tokens`, `POST /api_keys`, `GET /api_keys/{id}/secret`, `POST /m2m_tokens`, `/machines/{id}/secret_key`, `/oauth_applications/{id}/rotate_secret`, `/directories/{id}/rotate_api_key`, `/scim_directories/{id}/rotate_api_key` | The first is a person's token at Google or another service, and Mike's own could be among them. For the others: if the other spec gets a place where a value is kept and used without being seen, they can exist through that |
| **Only means Production** | `POST /instance/change_domain`, `PUT /beta_features/domain` | Clerk says so itself |
| **Nobody needs it** | `GET /public/interstitial` | It's a page for Clerk's own code |

**Clerk's other doors stay closed for both halves:** its Platform API, whose answers can hold the secret keys of all apps, its Frontend API, and its MCP server.

A call that a later version of Clerk's description brings exists nowhere until somebody sorted it by the question above.

### Fields that a tool doesn't have

Here the call exists, and only some of what it takes is left out.

| Where | Left out | Why |
| --- | --- | --- |
| Creating and changing a user, Production | `password`, `password_digest`, `password_hasher`, `skip_password_checks`, `totp_secret`, `backup_codes`, `bypass_client_trust`, `app_review_account` | Whoever picks one can sign in as that person, and a request only shows its length. An address is different: he sees it, and can judge it |
| `PATCH /instance`, Production | `allowed_origins`, `allowed_subdomains`, `subdomain_allowlist_enabled` | Another page could use the sign-ins of whoever opens it |
| `/oauth_applications`, Production | `consent_screen_enabled` | Without that page, one click on a link gives an app somebody's sign-in |
| Invitations, both kinds, Production | `redirect_url`, `ignore_existing`, `notify` | The page there gets the ticket that signs the person up. The other two invite somebody who's there already, or without a mail |

### What was on the list, and exists now

In Production it's Off, and asks him each time. In Development it's an ordinary tool.

| It was on the list | Why asking is enough |
| --- | --- |
| Creating a user, and changing a name or an address | The request says it in words: "Whoever reads mail at this address can sign in as Ana" |
| Removing a password, a passkey, a second step or a device, and merging two users | It gives nobody a way in. A person who lost their phone needs just that. `dry_run` shows a merge before it happens |
| Trying a password or a code | One try for each yes is no way to guess |
| Deleting, banning, locking and unlocking a user | He sees who it is. Bans need Clerk's Pro plan |
| Seeing and ending sessions, and making one last longer | It makes no new one |
| Invitations in bulk, the waitlist, and the lists of who may sign up | The request shows every address |
| Restrictions, protection, countries, the settings for organizations and for apps, and test mode | It can break a sign-in, and gives none away. He can put it back in Clerk's dashboard, which has a sign-in of its own |
| Token templates | A template [can't change whose token it is](https://clerk.com/docs/guides/sessions/jwt-templates) |
| Signing keys | Clerk makes them, and only shows the public part. Taking one back signs everybody out |
| Apps that sign in through Clerk | A new one is a stranger to Agent Tools until he lets it in. Those that his agents use are refused: see [the owner](#the-owner) |
| Organizations, roles, and what sites keep on a person | The request shows who gets which role |
| Taking back a token or a link, deleting a company sign-in, a domain or a redirect address | It closes a way in |
| Billing | It costs somebody money, and says so |

### The count

| | Development | Production |
| --- | --- | --- |
| Calls in Clerk's description | 271 | 271 |
| Don't exist | 12 | 34 |
| **Exist** | **259** | **237** |
| of them only look, by their method | 86 | 86 |

`POST /clients/verify`, `POST /api_keys/verify`, `POST /m2m_tokens/verify`, `POST /oauth_applications/access_tokens/verify`, `POST /proxy_checks`, the preview of a mail and a merge with `dry_run` only look too, though they're sent as a change.

## The owner

- **Who that is** comes from the hosted app, as `ownHosts()` does: the IDs in `OWNER_USER_ID` and `CLERK_OWNER_ID`, and all addresses and phone numbers of the owner's user, read at each call with the site's own key.
- **Their users in a half** are those with one of the IDs, or with one of the addresses, confirmed or not, or with a connected account that has one. Compare without upper and lower case.
- **One rule for every Write, made by hand or not:** nothing is sent that names the owner. Before it sends, the client looks through every value, also inside lists and in the address of the call, for the owner's IDs and addresses, and for the IDs of what belongs to them: their email addresses, phones, passkeys, connected accounts, wallets, devices, sessions and memberships. An address by itself doesn't say whose it is at Clerk, so the list comes from the owner's user.
- **By another door:** a session and a browser (`/clients/{id}`) are looked up first, because their answer names the user. A bulk call with the owner in it is refused as a whole.
- **When any of that is missing or fails, every Write refuses.** It's checked for the preview and again right before the change.
- **The apps that the owner's agents sign in with** can't be changed or deleted in Production. The hosted app knows their client IDs. With another return address, one agent could take another's place, with its settings.
- **What this can't hold in Development:** settings, company sign-ins and webhooks count for everybody there, the owner's user too. So somebody could get at that user in a roundabout way. It opens nothing at Agent Tools, which takes only sign-ins from Production, and the token at Google has no tool.
- **Known gap:** a user of the owner's with an address that isn't on their Production user isn't recognized.

## Development is real in one way: mail

Clerk sends mail and texts from Development too, to whatever address it's given, and the mail's text can be changed there. An agent could write to strangers in Mike's name.

- **So a tool in Development takes only addresses and numbers that Clerk keeps for tests:** `something+clerk_test@example.com`, and the made-up numbers from `+1 (XXX) 555-0100` to `555-0199`. Always at `example.com`, because that receives no mail even when somebody turns test mode off.
- **Sending a code to an address that's there already** looks the address up first, by the same rule.
- **With such an address, the code is always `424242`:** see [Clerk's page](https://clerk.com/docs/guides/development/testing/test-emails-and-phones). So a runner can also sign up on the site itself, without a tool.
- Development holds 100 users by default.

## Signing in as a test user

`clerk_development_create_sign_in` takes a user's ID and gives a link that signs a browser in as them. `POST /sign_in_tokens` makes an ordinary sign-in, `POST /agents/tasks` one with the mark `agt` that goes straight to a page. Try both, and take the one with fewer steps for a runner.

- **This link is shown to the agent,** though it's a way in. That's what the tool is for, and it only reaches a test user. The same goes for the other calls that make a sign-in there, for the link in an invitation, and for the page of webhooks.
- **It's not kept:** not in Activity, not in an error.
- It lasts ten minutes, and not Clerk's 30 days.

## What an answer leaves out

| In | Never shown |
| --- | --- |
| Both halves | `secret`, `secret_key`, `client_secret`, `api_key`, `access_token`, `id_token`, `token_secret`. The `subject` and the `redirect_url` in an event of the log |
| Production | Also `token`, `jwt`, `svix_url`, the `url` of an invitation and of a test run, and `private_metadata` |

- **An answer says what it left out,** by name.
- **Why the subject:** Clerk's code mails may have the code in it. That's from memory, and Clerk's pages don't settle it.
- **A machine or an app can still be made.** Its secret isn't shown, and the answer says that Mike finds or renews it in Clerk.

## The keys

- The page for them is `https://dashboard.clerk.com/~/api-keys`. The value is only shown when a key is made. Nobody has tried the steps in the spec: check the names of the buttons.
- **Task 1 has the field `developmentKey`,** and refuses `sk_live_`. Task 6 adds `productionKey`. From then on neither is `required`, and `connect` asks for at least one, as `packages/protect/connect.ts` does. A part without its key says so.
- **Which half a key is for** comes from its start, `sk_test_` or `sk_live_`, and `GET /instance` has to say the same.
- **Refused before saving:** a key for the other half, a publishable key (`pk_`), one that Clerk refuses, and the key that this site uses itself. The hosted app compares that last one and only says yes or no, so the connector never gets the site's key. It can't know the keys of the owner's other sites.
- **All calls go to `https://api.clerk.com/v1`,** which is fixed and no setting, with the version in the header `Clerk-API-Version`.
- **An ID needs Clerk's form** before it goes into an address, such as `user_` with letters and digits. `pathPart` does the rest.
- **The site shares Clerk's limit on calls** with this connector in Production: 2,000 in 10 seconds, and 100 in Development. After a 429, wait as long as `Retry-After` says.

## Clerk's log

- **It's short:** one day on the free plan, seven on Pro, thirty on Business. `retention_floor` says how far back it goes. `next_page_status: "unknown"` means that Clerk only searched a part. The answer says both, and an empty one never reads as "nothing happened". What a browser or a firewall stopped never gets to Clerk.
- **`GET /logs` groups a sign-in's events by itself.** Ask with `group_type` and `status`. A group is `completed`, `failed` or `abandoned`.
- **`identifier` finds an address only when a user has it.** For one that has none, look for `sign_in.failed` and `sign_in.rejected` with `payload_filter[identifier]`.
- **A list has no details** unless `payload_fields` names them, which needs a `type`. `GET /logs/{id}` gives all of them.
- **Clerk doesn't allow copying its log away.** One page for each call, and nothing of it is saved.

## What else Clerk has

| | Smaller rights | Why not now |
| --- | --- | --- |
| **A secret key** | None. Limiting it to addresses takes the Business plan in Production | It's what we take |
| [**Its MCP server**](https://clerk.com/docs/guides/ai/mcp/clerk-mcp-server) | Yes, with a sign-in | No tool deletes, invites or reads why a sign-in failed. `applications:manage` changes how people sign in. No price on the pages we read |
| [**Its Platform API**](https://clerk.com/docs/reference/platform-api) | Yes, with a key | A closed beta. No invitations. `include_secret_keys` gives out the keys of all apps, and the description doesn't say which right that takes |

**Several Clerk apps** would need a name and two keys each. A connector can't hold a list of keys today. The owner's sites share one app, so nobody builds that before there's a second one.

## How to tell that it's done

In tests, with a pretend Clerk that writes down each request:

1. **The lists hold.** Every call of Clerk's description is either a tool of a half or on that half's list, and never both. After every tool ran, nothing on a list was asked for, and no key went to the other half.
2. **The owner holds.** Every Write runs once with the owner's user in it: by ID, by address, by the ID of their address, in a list, as the second user of a merge, and when nobody can say who the owner is. Nothing is sent.
3. **Test addresses hold.** Every Write in Development that takes an address gets a real one, and nothing is sent.
4. **Answers hold.** The pretend Clerk puts a marked word into every field that's never shown, and a code into a mail's subject. No answer, no error and no line of Activity has it.
5. An ID such as `../sign_in_tokens` or `user_1/../../actor_tokens` sends nothing.

For real, once for each half. Mike does it, because only he can make a key:

1. **Development:** he connects it. An agent makes a test user, opens a page of one of his sites as them, reads that sign-in in the log and deletes them. Asked to delete his own user, it's refused before he's asked. Clerk's log names the new key.
2. **Production:** he connects it, and no agent sees anything new. He sets one agent's Reads to Ask, and it says who signed up last. He invites an address of his that has no user yet, and takes that back.
