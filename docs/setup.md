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

## Discord

| Field     | Where it comes from                                                                |
| --------- | ---------------------------------------------------------------------------------- |
| bot token | `home` has it, as a secret: `discord:botToken`. The same bot can keep serving both |
| server ID | `home` has it: `guildId`, under `discord`                                          |

If the token is lost, or for a new bot:

1. Open https://discord.com/developers/applications and pick the app, or select **New Application**.
2. Under **Bot**, select **Reset Token** and copy it. The old token stops working at once, in `home` too.
3. On the same page, turn on **Message Content Intent**. Without it, messages come back empty.
4. For a new bot: under **OAuth2**, tick `bot`, then **View Channels**, **Send Messages** and **Read Message History**. Open the address it makes and add the bot to the server.

Leave out the **Mention Everyone** permission unless the bot should be able to notify the whole server.

## Spotify

| Field         | Where it comes from                                |
| ------------- | -------------------------------------------------- |
| client ID     | `home` has it: `clientId`, under `spotify`         |
| client secret | `home` has it, as a secret: `spotify:clientSecret` |

The same app can serve both. Spotify requires the app's owner to have Premium.

For a new app:

1. Open https://developer.spotify.com/dashboard and select **Create app**.
2. Enter a name and description, `http://127.0.0.1:3000` as the redirect URI (it's never used), and tick **Web API**.
3. Under **Settings**, copy the client ID, then select **View client secret** and copy that.

## Graphite and text to speech

These run on the machine you call them from, not in the hosted app, so there's nothing to save. Each machine needs the programs behind them:

| Command    | macOS               | Debian or Ubuntu             |
| ---------- | ------------------- | ---------------------------- |
| `tts`      | `brew install lame` | `apt install espeak-ng lame` |
| `graphite` | Graphite's `gt`     | Graphite's `gt`              |

For `gt`, follow https://graphite.com/docs/install-the-cli and then run `gt auth`. Run `gt init` once in each repository.
