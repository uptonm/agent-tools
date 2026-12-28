# Building the Clerk connector

For Claude and the threads that build it. What it does and what it refuses is in [the spec](specs/clerk.md), which counts when the two differ. **Development went live in [#175](https://github.com/uptonm/agent-tools/pull/175). Production is still planned.**

What this says about Clerk comes from its public pages and the description of its Backend API, version `2026-11-18`, read on December 25, 2026. The release tests used a fake Clerk and synthetic keys. Correct this page when something turns out differently.

**Taking a call off the list of what must never exist needs Mike's yes,** and so does a thirteenth call that may exist. A pull request that changes either list says so in its first line.

## The tasks

Tasks 1 through 3 shipped together. Tasks 4 and 5 still need Mike’s approval. "Add a connector" in [AGENTS.md](../AGENTS.md#add-a-connector) says what every connector needs, and that isn't repeated here.

|     | Task                                                                  | Done when                                                                                                                             | After                   |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 1   | **Connect Development,** with `clerk_list_users` and `clerk_get_user` | One field, which takes only a Development key. Both lists of calls with their test. The status, the setup page and the preset Builder |                         |
| 2   | **`clerk_list_sign_ins` and `clerk_get_sign_in`**                     | A failed one says its step and Clerk's reason, also for an address that has no user. The answers say how far back they looked         | 1                       |
| 3   | **Know who the owner is at Clerk,** and `clerk_delete_test_user`      | Every refusal about the owner holds, on Allow and from a machine                                                                      | 1                       |
| 4   | **Connect Production**                                                | A second field. The Reads reach both halves. The refusals of a key. Nothing can delete there                                          | 2, 3, and the condition |
| 5   | **The three tools for invitations**                                   | No link in any answer. The owner's addresses are refused                                                                              | 4                       |

**The condition for 4 and 5:** on the live site, `requireOwner` refuses a session with `act` or `agt`, and the CLI has identities. Until then those two are blocked in Linear, so the queue doesn't start them.

Tasks 1, 3, 4 and 5 decide who gets in or who may do what, or handle keys. So they get the deep security review, and tests that break them on purpose.

## The calls that exist

Nine are live for Development. The table includes the three planned invitation calls, for twelve in all at `https://api.clerk.com/v1`. That address is fixed and no setting. They stand in one list, `packages/clerk/calls.ts`, each with the half that it may go to. The client takes a call from that list and nothing else, and refuses before it sends.

**Why so strict:** the site already has a Production key in its settings, so a second one gives little to somebody who breaks in. What's new is that agents call code that holds such a key. A mistake in that code is the danger.

| Call                            | Half                 | For                                              |
| ------------------------------- | -------------------- | ------------------------------------------------ |
| `GET /instance`                 | both                 | Which half a key belongs to                      |
| `GET /domains`                  | both                 | Which app it is, for the status                  |
| `GET /users`                    | both                 | `clerk_list_users`                               |
| `GET /users/count`              | both                 | `clerk_list_users`                               |
| `GET /users/{id}`               | both                 | `clerk_get_user`, and the look before a delete   |
| `DELETE /users/{id}`            | **Development only** | `clerk_delete_test_user`                         |
| `GET /logs`                     | both                 | `clerk_list_sign_ins`                            |
| `GET /logs/groups/{id}/events`  | both                 | `clerk_get_sign_in`                              |
| `GET /logs/{id}`                | both                 | `clerk_get_sign_in`, for the details of an event |
| `GET /invitations`              | Production only      | `clerk_list_invitations`                         |
| `POST /invitations`             | Production only      | `clerk_invite_user`                              |
| `POST /invitations/{id}/revoke` | Production only      | `clerk_revoke_invitation`                        |

- **Which half a key is for** comes from its start, `sk_test_` or `sk_live_`, and `GET /instance` has to say the same.
- **An ID needs Clerk's form** before it goes into an address, such as `user_` with letters and digits. `pathPart` does the rest.
- **Send the version** that this was read for, in the header `Clerk-API-Version`.

## The calls that must never exist

On no level, for nobody. A path alone stands for every method, and for everything below it. With a method in front, it's that one call only.

| Why                                                                                                                                                                                                                                                                                                | Calls                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **They sign in as somebody.** An agent could be the owner and approve its own requests. A session from `/sign_in_tokens` has no mark, as far as Clerk's pages say, so no check of ours would notice it. `/clients` and `/sessions` also end sessions                                               | `/sign_in_tokens`, `/actor_tokens`, `/agents/tasks`, `/testing_tokens`, `/sessions`, `/clients`                                                                                                                                                                                                                                                                                                                                                                                                    |
| **They change how somebody signs in, or try whether a password or code is right.** An agent could put an address that it reads on the owner's user. Merging moves addresses, passkeys and the second step to another user, for good. `POST /users` makes a user whose addresses count as confirmed | `POST /users`, `PATCH /users/{id}`, `/users/{id}/email_address`, `/users/{id}/phone_number`, `/email_addresses`, `/phone_numbers`, `/users/{id}/merge`, `/users/{id}/remove_password`, `/users/{id}/verify_password`, `/users/{id}/password`, `/users/{id}/verify_totp`, `/users/{id}/totp`, `/users/{id}/mfa`, `/users/{id}/backup_code`, `/users/{id}/passkeys`, `/users/{id}/trusted_devices`, `/users/{id}/biometric_credentials`, `/users/{id}/web3_wallets`, `/users/{id}/external_accounts` |
| **They let another service say who somebody is,** the owner too                                                                                                                                                                                                                                    | `/saml_connections`, `/enterprise_connections`, `/sso_bypass_allowlist_users`, `/directories`, `/scim_directories`, `/admin_portal_link_tokens`, `/organization_domains`, `/organizations/{id}/domains`                                                                                                                                                                                                                                                                                            |
| **They let people in or keep them out, past the one tool for it**                                                                                                                                                                                                                                  | `/invitations/bulk`, `DELETE /invitations/{id}`, `/organization_invitations`, `/waitlist_entries`, `/allowlist_identifiers`, `/blocklist_identifiers`, `/sign_ups`                                                                                                                                                                                                                                                                                                                                 |
| **They change how Clerk is set.** That can open the owner's sign-in, or break it for every site                                                                                                                                                                                                    | `PATCH /instance`, `/instance/restrictions`, `/instance/protect`, `/instance/communication`, `/instance/oauth_application_settings`, `/instance/change_domain`, `/instance/organization_settings`, `/beta_features`, `POST /domains`, `/domains/{id}`, `/proxy_checks`, `/redirect_urls`, `/jwt_templates`, `/templates`, `/webhooks`                                                                                                                                                              |
| **They touch the apps that sign in through Clerk.** The owner's agents are among them                                                                                                                                                                                                              | `/oauth_applications`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **They give out a key or a token, or change one.** The first is a person's token at Google or another service                                                                                                                                                                                      | `/users/{id}/oauth_access_tokens`, `/api_keys`, `/machines`, `/m2m_tokens`, `/signing_keys`                                                                                                                                                                                                                                                                                                                                                                                                        |
| **They read or write what a site may take for rights**                                                                                                                                                                                                                                             | `/users/{id}/metadata`, `/users/{id}/organization_memberships`, `/users/{id}/organization_invitations`, `/organizations`, `/organization_memberships`, `/organization_roles`, `/organization_permissions`, `/role_sets`                                                                                                                                                                                                                                                                            |

**The same goes for Clerk's other doors:** its Platform API, whose answers can hold the secret keys of all apps, its Frontend API, and its MCP server.

**Not now,** and only with Mike's yes:

| Why not                                                                                                         | Calls                                                                                                          |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| It deletes a real person's sign-in for good. That's rare, and he can do it in Clerk in a minute                 | `DELETE /users/{id}` in Production                                                                             |
| Bans need Clerk's Pro plan. Unlocking gives somebody who guesses codes more tries, and a lock can end by itself | `/users/{id}/ban`, `/users/{id}/unban`, `/users/ban`, `/users/unban`, `/users/{id}/lock`, `/users/{id}/unlock` |

**No use for it, so it isn't there either:** `/billing`, `/users/{id}/billing`, `/users/{id}/profile_image`, `/logs/schemas`, `/logs/types`, `/jwks`, `/public/interstitial`.

These lists cover every call of that version. A call that's in none of them is new at Clerk, and counts as one that must never exist until Mike says otherwise.

### The test that holds both lists

1. The list in the code is exactly the first nine above, all restricted to Development. Step 2 will need to check all twelve and their halves.
2. None of them matches a line in the list of what must never exist. That list stands in the test, written out with the reasons, so whoever adds a call reads why.
3. The pretend Clerk writes down each request. After every tool ran, on Development and on Production, nothing else was asked for, and `DELETE` only ever came with a Development key.
4. An ID such as `../sign_in_tokens` or `user_1/../../actor_tokens` sends nothing.

## The keys

- The page for them is `https://dashboard.clerk.com/~/api-keys`. The value is only shown when a key is made. Nobody has tried the steps in the spec: check the names of the buttons.
- **Task 1 has the field `developmentKey`,** and refuses `sk_live_`. Task 4 adds `productionKey`. From then on neither is `required`, and `connect` asks for at least one, as `packages/protect/connect.ts` does.
- **On the page where the owner connects Production,** it says that agents with Reads will see real people from then on, and names those agents. Those that only may ask are named apart. With none, it says so.
- **Refused before saving:** a key for the other half, a publishable key (`pk_`), one that Clerk refuses, and the key that this site uses itself. The hosted app compares that last one and only says yes or no, so the connector never gets the site's key. It can't know the keys of the owner's other sites.
- **The status** says which app and which halves are connected, and how many users each has.
- **The site shares Clerk's limit on calls** with this connector in Production: 2,000 in 10 seconds, and 100 in Development. After a 429, wait as long as `Retry-After` says.

## Who the owner is

- **It comes from the hosted app,** as `ownHosts()` does: the IDs in `OWNER_USER_ID` and `CLERK_OWNER_ID`, and all addresses of the owner's user, read at each call with the site's own key.
- **A user is the owner** with one of those IDs, or with one of those addresses, confirmed or not, or with a connected account that has one. Compare without upper and lower case. An address with `+clerk_test` in it is another address, so a runner can delete a test user that it made that way.
- **When that's missing or fails, every Write refuses.** It's checked for the preview and again right before the change.
- **Known gap:** a user of the owner's in Development with an address that isn't on their Production user isn't recognized.

## The tools

- **Which half:** with one connected, there's no question. With both, the agent has to name it, and gets a refusal that says both names when it doesn't. The answer says which half it looked at.
- **`clerk_delete_test_user`** takes only an ID, because a name or an address could be somebody else's by the time of the yes. The preview shows the name, the address, when they signed up and when they were last there. Careful words: "Deletes".
- **`clerk_invite_user`** takes one address and sends nothing else. No `redirect_url`: the page there would get the ticket that signs the person up. No `ignore_existing`, which would invite somebody who's there already. No `notify: false`, and no `public_metadata`. The action says that it counts for every site that shares this sign-in. Careful words: "Lets somebody in".
- **`clerk_revoke_invitation`** takes only an ID. It says that somebody can still sign up when sign-up is open. Careful words: `false`.
- **A runner makes a test user without a tool:** it signs up on the site in Development with [an address that Clerk keeps for tests](https://clerk.com/docs/guides/development/testing/test-emails-and-phones), such as `jane+clerk_test@example.com`, and the code `424242`. The description of `clerk_delete_test_user` says so. Development holds 100 users by default.
- **Answers name the fields that they show,** and drop the rest. Never shown: the `url` of an invitation, all metadata, phone numbers, IP addresses, a `redirect_url`, and the `subject` of a mail. Clerk's code mails may have the code in their subject. That's from memory, and Clerk's pages don't settle it.
- **`access` is `"off"`,** because it shows other people's names and addresses. `readsShow` is "who signed up, with their addresses". In `presets.ts`, Builder gets Writes on Ask. `runsOn` is `"hosted"`. The card says "Users, sign-ins and invitations."

### Clerk's log

- **It's short:** one day on the free plan, seven on Pro, thirty on Business. `retention_floor` says how far back it goes. `next_page_status: "unknown"` means that Clerk only searched a part. The answer says both, and an empty one never reads as "nothing happened". What a browser or a firewall stopped never gets to Clerk.
- **`GET /logs` groups a sign-in's events by itself.** Ask with `group_type` and `status`. A group is `completed`, `failed` or `abandoned`.
- **`identifier` finds an address only when a user has it.** For one that has none, look for `sign_in.failed` and `sign_in.rejected` with `payload_filter[identifier]`.
- **A list has no details** unless `payload_fields` names them, which needs a `type`. `GET /logs/{id}` gives all of them.
- **Clerk doesn't allow copying its log away.** One page for each call, and nothing of it is saved.

## What else Clerk has

|                                                                             | Smaller rights                                                       | Why not now                                                                                                                                 |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **A secret key**                                                            | None. Limiting it to addresses takes the Business plan in Production | It's what we take                                                                                                                           |
| [**Its MCP server**](https://clerk.com/docs/guides/ai/mcp/clerk-mcp-server) | Yes, with a sign-in                                                  | No tool deletes, invites or reads why a sign-in failed. `applications:manage` changes how people sign in. No price on the pages we read     |
| [**Its Platform API**](https://clerk.com/docs/reference/platform-api)       | Yes, with a key                                                      | A closed beta. No invitations. `include_secret_keys` gives out the keys of all apps, and the description doesn't say which right that takes |

**We switch when** one of the last two is open to everybody, can do what the eight tools do, works for one app alone, and can't hand out secret keys. The tools keep their names.

**Several Clerk apps** would need a name and two keys each, and an input that names the app. A connector can't hold a list of keys today. The owner's sites share one app, so nobody builds that before there's a second one.

## How to tell that it's done

In tests, with a pretend Clerk:

- The test of both lists, above.
- The owner can't be deleted: by ID, by an address, by a connected account, and when nobody can say who the owner is.
- A mail with a code in its subject, an invitation with a link and a user with metadata: none of that is in any answer.

For real, once for each step. Mike does it, because only he can make a key:

1. **Development:** he connects it. An agent signs up a test user on one of his sites, finds it, reads its sign-in in the log and deletes it. Asked to delete his own user, it's refused before he's asked. Clerk's log names the new key.
2. **Production:** he connects it. An agent says who signed up last, and explains a sign-in that he let fail on purpose. He invites an address of his that has no user yet, and takes that back.
