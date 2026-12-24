# Setting up the connectors

What each connector needs before its tools work. Save the values at https://tools.uptonm.dev/connectors, under the service's name. `agent-tools status` then says whether they work.

`home config export` shows the settings `home` already has, on the machine where it's set up. `home secrets export --out <file>` writes its secrets to a file in plain text, so delete that file afterwards.

## Vercel

| Field           | Where it comes from                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| access token    | New. `home` used the login of the `vercel` command, which only works on that machine                    |
| team            | `home` has it: `teamSlug`, under `vercel`. It's also the first part of the team's address on vercel.com |
| default project | Optional. `home` may have it: `defaultProject`, under `vercel`                                          |

To make the token:

1. Open https://vercel.com/account/tokens.
2. Enter `agent-tools` as the name.
3. Open **Scope**, pick the team, then **All Projects**. **Full Account** would also work, but reaches more than it needs to.
4. Pick an expiration and select **Create**. The tools stop working on that day, so note it.
5. Copy the token now. Vercel shows it once.

Vercel has no read-only tokens: this one can change the team's projects. The connector itself can only read.
