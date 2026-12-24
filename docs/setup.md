# Setting up the connectors

What each connector needs before its tools work. Save the values at https://tools.uptonm.dev/connectors, under the service's name. `agent-tools status` then says whether they work.

`home config export` shows the settings `home` already has, on the machine where it's set up. `home secrets export --out <file>` writes its secrets to a file in plain text, so delete that file afterwards.

## Google

Gmail, Calendar and Drive share one connector and one sign-in.

| Field               | Where it comes from                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------- |
| OAuth client ID     | New, from the steps below                                                                    |
| OAuth client secret | New, from the steps below                                                                    |
| sign-in             | The **Connect Google** button. There's nothing to paste, and `home`'s sign-ins can't be used |

**`home`'s client can't be reused.** `home` has a client ID and secret, but for a **Desktop app**, and Google only sends a website's sign-ins to a **Web application** client.

**Use a new Google Cloud project too.** Disconnect ends the sign-in at Google, and [Google then ends it for every client in the same project](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke). In `home`'s project, that would sign `home` out as well.

1. Open https://console.cloud.google.com/projectcreate, enter `agent-tools` as the name, and select **Create**. It's free and needs no billing account. Check that the new project is the one selected at the top of the page.
2. Turn on the three APIs. Open each link and select **Enable**:
   - https://console.cloud.google.com/apis/library/gmail.googleapis.com
   - https://console.cloud.google.com/apis/library/calendar-json.googleapis.com
   - https://console.cloud.google.com/apis/library/drive.googleapis.com
3. Open https://console.cloud.google.com/auth/overview and select **Get started**. Enter `agent-tools` as the app name and your own address as both the support and the contact address. Pick **External** as the audience, then **Create**.
4. Open https://console.cloud.google.com/auth/audience and select **Publish app**, then **Confirm**. The status must say **In production**. While it says **Testing**, [Google ends every sign-in after 7 days](https://developers.google.com/identity/protocols/oauth2#expiration). Don't start Google's verification: an app with fewer than 100 users doesn't need it.
5. Open https://console.cloud.google.com/auth/clients and select **Create client**. Pick **Web application** as the type and enter `agent-tools` as the name. Under **Authorized redirect URIs**, add exactly this, then select **Create**:

   ```
   https://tools.uptonm.dev/connectors/google/callback
   ```

6. Copy the client ID and the client secret now. Google shows the secret once.
7. Open https://tools.uptonm.dev/connectors. Under Google, paste both and select **Save**. Then select **Connect Google** and pick your account.
8. Google says it hasn't verified this app, because it's your own. Select **Advanced**, then **Go to agent-tools (unsafe)**.
9. Tick every box, then select **Continue**. A box you leave empty only turns off the tools that need it, and the Connectors page says which. To add it later, select **Connect Google again**.

If the app was still in **Testing** when you connected, connect again after publishing it. The first sign-in still ends after 7 days.

What the boxes allow:

| Google's permission    | What the tools do with it                                                       |
| ---------------------- | ------------------------------------------------------------------------------- |
| `gmail.modify`         | Read, label, archive and trash mail. It also allows sending, which no tool does |
| `gmail.settings.basic` | Create and delete filters                                                       |
| `calendar.readonly`    | Read calendars and events                                                       |
| `drive.readonly`       | Read files                                                                      |

You need to connect again after you change your Google password, because that ends every sign-in that includes Gmail, or after six months without use. To use another account, select **Disconnect Google** first.

## GitHub

The tools act as a GitHub App of their own, never as you. The App can only read. `home` has nothing to copy: it used the login of the `gh` command.

| Field        | Where it comes from                                                                       |
| ------------ | ----------------------------------------------------------------------------------------- |
| App ID       | The App's settings page on GitHub                                                         |
| private key  | New. A .pem file that GitHub makes for the App                                            |
| default repo | Optional. `home` may have it: `defaultRepo`, under `github`. You can add it after the App |

**With the App you already have,** which works from a phone:

1. Open https://github.com/settings/apps/uptonm-agent-tools and note the App ID.
2. Go to **Credentials**, then **Key pairs**, and select **New key**. GitHub downloads a `.pem` file, once.
3. Open https://tools.uptonm.dev/connectors. Under GitHub, enter the App ID and choose the file, or paste all of its text.
4. Select **Check and save**. GitHub is asked first, and nothing is saved unless it accepts them. The page then lists the repos the App can read.
5. Delete the downloaded file.

**With a new App:** select **Create the App on GitHub** on the same page, confirm on GitHub, and pick the repos. GitHub sends you back, and there's nothing to copy.

The App needs these repository permissions, all read-only: Metadata, Contents, Pull requests, Issues, Actions, Checks and Commit statuses. It needs no webhook, callback URL or setup URL. When a permission is missing, the tool that needs it names it.

To replace the key, make a new one the same way, save it under **Replace the App or its key**, then delete the old one on GitHub.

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
