# Setting up Agent Tools

Go through the list from top to bottom. You can stop after any step: what you've connected works without the rest. Only the devices at home depend on an earlier step, Home Connection.

1. [Install the CLI and sign in](#install-the-cli-and-sign-in)
2. [Get the values `home` already has](#get-the-values-home-already-has)
3. [Register the server's apps](#register-the-servers-apps), once, as the owner
4. Connect the online services: [Clerk](#clerk), [Linear](#linear), [GitHub](#github), [Discord](#discord), [Vercel](#vercel), [Google](#google), [Spotify](#spotify), [Cloudflare](#cloudflare), [T3 Code](#t3-code)
5. [Set up Home Connection](#home-connection)
6. Connect the devices at home: [Home Assistant](#home-assistant), [Beszel](#beszel), [Uptime Kuma](#uptime-kuma), [UniFi](#unifi), [UniFi Protect](#unifi-protect), [Sonos](#sonos)
7. [Install the programs for Graphite and text to speech](#graphite-and-text-to-speech)
8. [Connect agents](#agents), such as Muse, Claude and ChatGPT
9. [Turn on notifications](#notifications)
10. [Check and clean up](#check-and-clean-up)

At the end is [Home Connection by hand](#home-connection-by-hand), for a machine that the command can't handle.

Save each service's values at https://tools.uptonm.dev/connectors/add, on its own page. Saved keys are encrypted and never shown again.

## Hosted app setup

For a new instance, configure Clerk for web sign-in, PostgreSQL for storage and
a Vercel project rooted at `apps/mcp`. The app uses Clerk and database settings,
a 32-byte base64 key for encrypting stored credentials, a stable owner ID and
the production hostname. See the [server settings](../apps/mcp/server/settings.ts)
and [migration entry point](../apps/mcp/db/migrate.ts) for the configuration
the app reads. Use the pooled database URL for app traffic and the direct URL
for migrations.

The [CI workflow](../.github/workflows/ci.yml) shows how GitHub authenticates to
Vercel via OIDC, runs the checks and triggers deployment. Once the app is
deployed, [register the server's apps](#register-the-servers-apps) for the
connectors you intend to use.

## Install the CLI and sign in

1. Open https://tools.uptonm.dev/machines and press **Make an install command**.
2. Paste the command on the machine you want to set up, within ten minutes. It works once.
3. Open the link it prints, on any device. Check that the page shows the same code as the machine. Say what the sign-in counts as, and press **Connect**:
   - **Unnamed** is chosen first. A call from that machine doesn't count as you. It counts as an agent called Unnamed, which may do what you pick for it. On a machine that has no Unnamed yet, it starts with every tool off, and the page leads you to where you turn on what it needs. This is right for a machine where agents run.
   - **Count it as me.** A call from that machine counts as you, with no limits and without asking. So does any agent there that can read the sign-in.

The command says afterwards which of the two it became, and `agent-tools who` says it at any time.

This works on Linux and on a Mac with Apple silicon, without sudo and without a GitHub login. If it says that it changed your PATH, open a new terminal. On a machine that counts as you, `agent-tools status` then says which connectors work. Do this on every machine that should have the tools. To update later, run `agent-tools upgrade`.

### Machines

**Whatever runs the CLI with a sign-in that counts as you is you, a coding agent or a script included.** It can use every service you connected, without being asked. That includes sending messages, merging, changing settings and deleting. The permissions and approvals under [Agents](#agents) don't apply to it. They do apply to an agent with a sign-in of its own, and to a sign-in that counts as Unnamed: see [An agent on a machine](#an-agent-on-a-machine) and [A machine where nothing counts as you](#a-machine-where-nothing-counts-as-you).

- Changing something needs `--confirm`. That stops a slip, and nobody who means it.
- https://tools.uptonm.dev/activity shows every call that went through the CLI, and which machine it came from. It doesn't show who made it there. `graphite` and `tts` run on the machine itself, so they don't show up.
- **Home Connection's own sign-in is different.** It belongs to a service that's always on, so it can't use any tool. All it can do is get its own keys, ask whether Home Connection works, and get a newer CLI. The Machines page says which one it is. `agent-tools home-connection install` makes it, and the page where you connect it doesn't ask what it counts as: it's only for Home Connection from the start. If you run `agent-tools serve` as your own user with a sign-in that counts as you, that sign-in is limited in the same way, until you run `agent-tools login` again.
- So count a sign-in as you only on a machine where you trust everything that runs as your user. To take a machine's access away, open it at https://tools.uptonm.dev/machines and press **Revoke** next to the sign-in. It counts right away.

**Each machine has a page of its own.** It lists who's signed in there: you, each sign-in that counts as Unnamed, Home Connection, and the agents that say they're on it. Each has its own button, which ends that one sign-in and nothing else. If you revoke your own, the agents there stay in, and the page says how many. **Sign out everything** ends all that the page lists at once, and lists it first: your sign-ins, those that count as Unnamed, each agent with what it asked for, and Home Connection, which then stops until you set it up again. What signs in after you opened the page stays in, and the page says so afterwards.

A machine is known by the name its sign-ins gave. Two with the same name share a page, and nothing ever ends because of a name. Names are the same only if they're exactly the same: "Boris" and "boris" are two machines. An agent's name for its machine is saved with each run of spaces as one space, and with letters that can be written in two ways written in one. So two names that read the same on the page are the same.

The page also has a word for the machine. **What you set decides the word.** What the agents' own CLIs found is only shown, and never changes whose a call is.

- **Open.** A sign-in there counts as you, so whatever uses it does too. A machine is Open while one sign-in on it counts as you. It's also Open while an agent there could read a sign-in of yours that works, whatever machine that sign-in names: with it, the agent could act as you. While no agent is on it, the word is gray and warns of nothing: only you are there. It turns yellow with the first agent.
- **Separate.** A sign-in there counts as you, and you said that each agent there has a user or a container of its own. **Call it Separate** only shows while the machine has an agent and no agent's CLI found a way out. Your word covers the agents and the sign-ins of yours that were there when you said it. When another agent gets in there, the machine is Open again by itself, from the same moment, and it stays Open when that agent is gone. A sign-in of yours that comes later makes it Open too. Going back to Separate is your press again. When the last agent leaves, the page shows Open, and your word stays saved for when there's an agent again.
- **Guarded.** No sign-in there counts as you, and no agent there could read one of yours that works. See [A machine where nothing counts as you](#a-machine-where-nothing-counts-as-you).

Below the word, the page says what each agent's own CLI found when it asked to get in, and when that was. Nobody else checked it.

- On an Open machine, the page lists what keeps its agents from being apart from you: an agent could become root, it could read a sign-in of yours, or two agents share a user.
- If none found anything, the page says that nothing speaks against Separate. The machine stays Open all the same until you call it Separate. An agent's word is never enough for that.
- On a Guarded machine, an agent that can become root, or two that share a user, don't make anything count as you. So it stays Guarded. The page says which agent can use more than its own sign-in: one that can become root can use every sign-in on the machine, and do the most that any of them may.

The word changes nothing about what anybody may do.

### A machine where nothing counts as you

On a machine where agents run as your own user, an agent can read the sign-in that's saved for you there. While that sign-in counts as you, so does the agent. A **Guarded** machine has no such sign-in: yours there counts as **Unnamed**, an agent like the others, with what you pick for it.

There are two ways to get one:

- **A new machine.** Leave **Unnamed** chosen on the page where you connect it.
- **A machine that counts as you now.** Open its page under [Machines](https://tools.uptonm.dev/machines) and select **See what changes** under **Guard this machine**. Nothing changes before you press **Count as Unnamed** on the next page. That page lists first:
  - each sign-in of yours that becomes Unnamed. Only those listed change. One that comes after you opened the page isn't touched, and if one of them is gone by then, nothing happens and you look again.
  - what Unnamed may do. You pick a preset and change what you like, as for any agent. If the machine has an Unnamed already, your sign-ins join it, with what it may do now.
  - what you can no longer do from that machine.

From its next call, the sign-in is Unnamed's, with the same file on the machine. So:

- **Your scripts there are Unnamed.** Whatever runs `agent-tools` there without an agent's name may do what Unnamed may. A tool on Ask waits for you in Approvals. A tool that's off is refused, and the refusal names the page where you change it.
- **So are you, when you type there.** Nothing gets past what's off for Unnamed, and nothing that you type there says "this is me". You change what Unnamed may do on the site, on its page under [Agents](https://tools.uptonm.dev/agents).
- **Pause all sign-ins** stops Unnamed too.
- **Four things are only for a sign-in that counts as you,** so they stop working from that machine: answering a tool's question in the terminal, which comes to Approvals instead. `agent-tools status`. Running `agent-tools serve` by hand. And `agent-tools home-connection`, to install, check or remove Home Connection. Home Connection that's installed there already has a sign-in of its own, and goes on. `agent-tools upgrade` and `agent-tools agent add` still work.

**No button takes this back.** A sign-in that counts as Unnamed never counts as you again. To count as you on that machine again, run `agent-tools login` there and pick **Count it as me**. That makes a new sign-in, and the machine is Open again.

Each sign-in that counts as Unnamed has its own **Sign out** on the machine's page. The last one takes the machine's Unnamed with it, and what it asked for is cancelled. **Disconnect** on Unnamed's own page ends all of its sign-ins on that machine at once.

If the site is ever rolled back to a version from before this, that version sees such a sign-in as signed out. It never sees it as you.

### An agent on a machine

An agent that runs on a machine can have a sign-in of its own. Then it's an agent like those under [Agents](#agents): it may do what you picked, a call on Ask waits for you, and Activity shows its name.

```sh
agent-tools agent add codex
```

Run it as the user that the agent runs as, or let the agent run it. The name is yours to choose: small letters, digits and hyphens, up to 40. It can't be unnamed, in any case: that is the built-in agent for a call that gives no name. `--machine <name>` gives the machine another name than its own.

1. **The command looks at the machine,** and prints what it found before it asks for anything:
   - which user it runs as, and whether that's in a container.
   - whether that user can become root: it is root, it may use Docker, or `sudo -n true` works. That last check runs sudo once, without a password. The command says so before it does, because the machine may write it down as an attempt, and tell its administrator.
   - whether it can read a sign-in of yours: the one saved for its own user, and those of other users in the folder next to its home, up to 1,000 of them. Only the hashes of those tokens leave the machine, at most 20, and the hosted app knows which of them are yours and still work. It reads at most 4 KB of each file, and only a real file.
   - If looking takes more than 15 seconds, the command stops and asks for nothing.
2. **It prints a link and a code.** Open the link on any device and check that the page shows the same code.
3. **The page shows what the command found,** and warns you if the agent can become root or read a sign-in of yours. Root reads every sign-in on the machine, so there your choice only stops mistakes. All of it is what the agent's own CLI says. Nobody checked it, so the page says "Says it's" wherever it shows the machine and the user.
4. **Pick a preset, change what you like, and select Allow.** With **Don't allow**, nothing changes anywhere.

After that the command saves the agent's sign-in, and the agent is on the [Agents page](https://tools.uptonm.dev/agents).

- **`agent-tools who`** says who a call from there is from: you, Unnamed, an agent with its name, or Home Connection. The hosted app says it, by the sign-in alone.
- **A call names its agent,** with `agent-tools --as codex ...` or with `AGENT_TOOLS_AGENT=codex` in the settings of the agent's app. Such a call only ever uses that agent's own sign-in. If that's missing or broken, the call ends and says how to get one. It never uses the machine's own instead. A call that names nobody uses the machine's own sign-in, and has none if the machine has none: also where an agent has its own user or container. It's then told which agents have a sign-in there, and how to name one. The flag wins over the setting. A name that's set but empty, or not a valid name, is an error. The flag goes before the command. Anywhere else it's an error that says where it goes, and nothing is sent: `agent-tools who --as codex` would otherwise be a call without a name.
- **A call on Ask waits,** as it does for other agents. The CLI prints the request, waits up to ten minutes, and gives the answer once you approve. Ctrl-C loses nothing: `agent-tools answer <request>` gets the answer later, and the call still runs at most once.
- **An agent with a machine, a user or a container of its own,** such as T3 Code on its virtual machine: run `agent-tools agent add t3-code` inside it, and set `AGENT_TOOLS_AGENT=t3-code` once in the environment that its commands get. Then every call from there is that agent's. The command says so when the machine has no sign-in of its own. Without the setting, a call there names nobody and gets nothing, and it says how to name itself.
- **Give such a machine a name of its own.** A machine is known by its name alone. A virtual machine that calls itself what its host is called is listed on the host's page, and what its CLI finds counts there: root inside it would keep you from calling the host Separate. If it has the host's name, give it another: `agent-tools agent add t3-code --machine boris-t3`.
- **Each agent's sign-in has a file of its own,** `~/.config/agent-tools/agents/<name>.json`, next to the machine's own, `login.json`. `agent add` never touches the machine's own or another agent's. All that it replaces is an older sign-in of the same agent, once you allow the new one and not before. A sign-in that an older CLI saved in `login.json` for an agent keeps working. If you then run `agent-tools login` there, it's moved to the agent's own file first.
- **An agent that runs as your own user can read the machine's own sign-in.** The command says so, the page warns you before you allow it, and the machine's page names it. While that sign-in counts as you, so does the agent. To change that, [guard the machine](#a-machine-where-nothing-counts-as-you).
- **The agent's app can name it for every command.** For an agent called `claude-code`, the command adds one line to Claude Code's settings once you've allowed it, and shows the line before it asks. For one called `codex`, it prints the lines for Codex's settings. See [Make the agent's app name it](#make-the-agents-app-name-it).
- **The same name on the same machine again is a new agent.** The page says that there is one already. When you allow the new one, the old one is disconnected and you pick again what it may do. Until then, the old one works as before.
- **To end it,** select **Disconnect** on the agent's page or on its machine's page. Its sign-in is deleted, it counts from its next call, and what it asked for is cancelled. It can't be let back in: to come back, it runs `agent-tools agent add` again. **Pause all sign-ins** stops these agents too.

### Make the agent's app name it

**Nobody has tried either of these with the app itself.** They're written from each app's documentation. To see whether it works, run this from inside the agent, as a command that the agent runs:

```sh
agent-tools who
```

It has to say the agent's name. If it says you or Unnamed, the app didn't pass the name on, and the agent's commands use the machine's own sign-in. If it says that the call names no agent, the app didn't pass the name on either, and the machine has no sign-in of its own, so the agent's commands get nothing.

- **Claude Code.** `agent-tools agent add claude-code` adds this to `~/.claude/settings.json` once you've allowed the agent, and shows it first. Claude Code [passes it](https://code.claude.com/docs/en/settings-reference#env) to every command that it runs.

  ```json
  "env": { "AGENT_TOOLS_AGENT": "claude-code" }
  ```

  The rest of the file is kept, and so is the order of what's in it. The file is written again as a whole, with two spaces to a level, so its spacing may change. If the file is a link, what the link leads to is changed, and the link stays. Nothing is written if the line is there already, if the file names another agent, if it isn't valid JSON, or if Claude Code has no `~/.claude` folder for that user. The command says which of these it is before it asks you for anything, and prints the line for you to add once the agent is in. `--no-settings` leaves the file alone in any case. A session that's open may need a restart.

- **Codex.** `agent-tools agent add codex` prints these lines for `~/.codex/config.toml` and writes nothing. Codex [adds what's in `set`](https://developers.openai.com/codex/config-advanced#shell-environment-policy) to every command that it runs. If the file has a `[shell_environment_policy]` already, add the value to its `set`.

  ```toml
  [shell_environment_policy]
  set = { AGENT_TOOLS_AGENT = "codex" }
  ```

- **Any other app.** Set `AGENT_TOOLS_AGENT=<name>` where the app's settings take environment variables for the commands that it runs, or put `--as <name>` before each command.

### A worker without sudo

An agent that has to work on a Linux machine itself, such as on Boris, gets a user of its own there, without `sudo`. The queue can't give it tasks: you start it yourself.

From a checkout of Agent Tools on that machine, one command makes the user and one removes it:

```sh
sudo bash scripts/host-worker/install.sh
sudo bash scripts/host-worker/remove.sh
```

The user is called `claude-worker`. It has no password and no group but its own, so no Docker either, and only it can get into its home folder. `install.sh` then tries, as that user, whether it can:

- use `sudo`, or write to the socket of Docker or another program that runs containers,
- get into the home folder of a person or of root,
- read a sign-in of Agent Tools in any account's folder.

If it can, the command says which and how to close it, and takes a new user away again. Run it again at any time to check once more, such as after somebody new got an account there.

**That's less than a machine of its own.** It can read what every user of the machine can read, the command lines of running programs included. It reaches whatever answers on the machine itself and on your home network, and Off and Ask don't apply there.

Then sign it in, as that user (`sudo -iu claude-worker`):

1. [Install Claude Code](https://code.claude.com/docs/en/setup), run `claude` and sign in.
2. Install the CLI with a command from [Machines](https://tools.uptonm.dev/machines). When it prints a link to sign the machine in, press Ctrl+C: this user needs no sign-in but its agent's. Open a new shell.
3. Run `agent-tools agent add claude-code --app https://tools.uptonm.dev`, pick what it may do and select **Allow**.

Then the machine's page can [call it Separate](#machines). `remove.sh` asks you to type the user's name, and deletes its folder with all that's in it. Disconnect its agent afterwards.

## Get the values `home` already has

Run these on a machine where `home` is set up:

```sh
home config export                              # settings, printed
home secrets export --out ~/home-secrets.json   # keys and passwords, in plain text
```

The tables below say which value goes where. `beszel:password` means the entry for `beszel` with the key `password`. The last step deletes the file.

## Register the server's apps

Linear, GitHub, Discord, Google, Spotify, Cloudflare and Vercel each have to know agent-tools before anyone can connect them with a button. The owner registers it once for each, as an app of its own that nothing else uses, and saves what comes out as settings of the Vercel project, next to Clerk's keys. A service without its settings isn't on the site, and its tools aren't offered. Vercel is the exception: without its settings, its page asks for an access token instead.

Do as many at a time as you like. An agent can do the steps marked _no secret_ for you in a browser. Do the ones marked **secret** yourself.

All but Vercel have been registered. For those, you only need the rest of this section to replace something, or to start over.

Where a service takes a logo for the app, it's [service-logo-512.png](service-logo-512.png).

1. Register agent-tools with the services you want, in any order: [Spotify](#register-spotify), [Discord](#register-discord), [Linear](#register-linear), [Cloudflare](#register-cloudflare), [Google](#register-google), [GitHub](#register-github), [Vercel](#register-vercel).
2. **Secret.** Fill in this block. Leave out the lines of the services you skip, and never save only a part of one service's.

   ```sh
   SPOTIFY_CLIENT_ID=
   SPOTIFY_CLIENT_SECRET=
   DISCORD_CLIENT_ID=
   DISCORD_CLIENT_SECRET=
   DISCORD_BOT_TOKEN=
   LINEAR_CLIENT_ID=
   LINEAR_CLIENT_SECRET=
   CLOUDFLARE_CLIENT_ID=
   CLOUDFLARE_CLIENT_SECRET=
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   VERCEL_SLUG=
   VERCEL_TEAM=
   VERCEL_CLIENT_ID=
   VERCEL_CLIENT_SECRET=
   ```

3. **Secret.** Open the project's [environment variables](https://vercel.com/mike-uptons-projects/agent-tools/settings/environment-variables), add a new one, and paste the whole block into the name field. Vercel splits it up. Pick all three environments, mark them as secret, and save. Clerk's keys are different: they're for **Production** only.
4. _No secret._ If a deploy is running, wait until it's done, or its older settings could end up live. Then open the project's [deployments](https://vercel.com/mike-uptons-projects/agent-tools/deployments). In the menu of the one marked **Current**, select **Redeploy**. New settings only count after this. Another deployment would bring back older code.

The deploy first asks each service whether its values are right. If one is wrong, the deploy stops, its log names the service and the settings, and the site keeps running as it was. Correct them, or remove all of that service's settings, and redeploy. Remove settings yourself, in Vercel's dashboard: Vercel doesn't let an agent do that without a person's approval. The check finds a wrong ID, secret, token or key for all seven services. It can't see a wrong redirect address, a missing permission, or another integration's or team's slug on Vercel: those show up when you select Connect.

To replace a secret, change its setting and redeploy. Delete the old one at the service after that.

### Register Spotify

Spotify only offers this in the browser. The app's owner needs Premium.

1. _No secret._ Open https://developer.spotify.com/dashboard and select **Create app**. Name it `agent-tools`, pick **Web API**, and add this under **Redirect URIs**:

   ```text
   https://tools.uptonm.dev/connectors/spotify/callback
   ```

2. **Secret.** In the app's settings, copy the client ID to `SPOTIFY_CLIENT_ID` and the client secret to `SPOTIFY_CLIENT_SECRET`.

Spotify has no field for a logo. Five more people can use the app once you list them under **User Management**.

### Register Discord

The bot can only be set up in the browser. It isn't `home`'s: Connect brings this one into your server.

1. _No secret._ Open https://discord.com/developers/applications and select **New Application**. Name it `agent-tools`, and give it the logo. The bot has a logo of its own, under **Bot**: use the same.
2. _No secret._ Under **Installation**, set the install link to **None**. Under **Bot**, turn off **Public Bot**, so that only you can add it to a server.
3. _No secret._ Also under **Bot**, turn on **Message Content Intent**, and leave the other two intents off. Without it, messages come back empty.
4. _No secret._ Under **OAuth2**, add this under **Redirects**, and save:

   ```text
   https://tools.uptonm.dev/connectors/discord/callback
   ```

5. **Secret.** Copy three values:

   | Setting                 | Value                                           |
   | ----------------------- | ----------------------------------------------- |
   | `DISCORD_CLIENT_ID`     | the client ID, under **OAuth2**                 |
   | `DISCORD_CLIENT_SECRET` | the client secret there, after **Reset Secret** |
   | `DISCORD_BOT_TOKEN`     | the token under **Bot**, after **Reset Token**  |

   Discord shows the secret and the token once. A reset ends the old one.

### Register Linear

You have to be an admin of the workspace. Linear's API can't do this with a personal API key.

1. **Secret**, because Linear may show the client secret right away. Open [Linear's form](https://linear.app/settings/api/applications/new?manifest=%7B%22schemaVersion%22%3A%221.0.0%22%2C%22distribution%22%3A%22private%22%2C%22display%22%3A%7B%22description%22%3A%22Lets%20my%20agents%20and%20scripts%20use%20Linear%20as%20me.%22%7D%2C%22developer%22%3A%7B%22name%22%3A%22agent-tools%22%7D%2C%22oauth%22%3A%7B%22client_name%22%3A%22agent-tools%22%2C%22client_uri%22%3A%22https%3A%2F%2Ftools.uptonm.dev%22%2C%22redirect_uris%22%3A%5B%22https%3A%2F%2Ftools.uptonm.dev%2Fconnectors%2Flinear%2Fcallback%22%5D%2C%22grant_types%22%3A%5B%22authorization_code%22%5D%7D%7D). It's filled in already. Check that this is its callback URL, and create the app:

   ```text
   https://tools.uptonm.dev/connectors/linear/callback
   ```

2. **Secret.** Copy the client ID to `LINEAR_CLIENT_ID` and the client secret to `LINEAR_CLIENT_SECRET`.
3. _No secret._ Give the app the logo.

### Register Cloudflare

One client serves both the Connect button and [setting up Home Connection](#set-it-up). That's why it has two redirect URLs.

You need the role Super Administrator, Administrator or OAuth Client Write in the account. Cloudflare's API can make a client too, but only with a token that you'd first have to make in the browser.

1. _No secret._ Open [OAuth clients](https://dash.cloudflare.com/?to=/:account/oauth-clients) under **Manage Account**, and select **Create client**. Name it `agent-tools`, and give it the logo.
2. _No secret._ Pick the response type **Code**, the grant types **Authorization Code** and **Refresh Token**, and the token authentication method **Client Secret Basic**. Enter both of these as redirect URLs, then select **Continue**:

   ```text
   https://tools.uptonm.dev/connectors/cloudflare/callback
   https://tools.uptonm.dev/home-box/cloudflare/callback
   ```

3. _No secret._ Add the 83 permissions in [scopes.ts](../packages/cloudflare/scopes.ts): the six that the tools need, and the optional ones. If one is missing, Cloudflare refuses every sign-in.
4. _No secret._ Under **Choose optional scopes**, leave **Required** on for the six, and turn it off for everything else. Cloudflare doesn't let anyone leave out a required one when they sign in.
5. **Secret.** Select **Create client**. Copy the client ID to `CLOUDFLARE_CLIENT_ID` and the client secret to `CLOUDFLARE_CLIENT_SECRET`. Cloudflare shows the secret once. Leave the client private: then only members of your account can sign in with it.

### Register Google

It's an ordinary client in the Google Cloud project `uptonm-dev`. Google only makes such clients in the browser. It's free and needs no billing account. In each step, check that this project is selected at the top of the page.

**Change nothing else in this project.** Signing in to every uptonm.dev site goes through another client in it, and both share the pages **Branding**, **Audience** and **Data Access**.

1. _No secret._ Select **Enable** for each of these ten APIs. The newer tools go through Google's servers for agents, which Google calls MCP servers. Each of those needs the API of its product too.

   | Product  | API                                                                                               | For agents                                                                                   |
   | -------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
   | Gmail    | [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com)                   | [Gmail MCP API](https://console.cloud.google.com/apis/library/gmailmcp.googleapis.com)       |
   | Calendar | [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) | [Calendar MCP API](https://console.cloud.google.com/apis/library/calendarmcp.googleapis.com) |
   | Drive    | [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)            | [Drive MCP API](https://console.cloud.google.com/apis/library/drivemcp.googleapis.com)       |
   | Docs     | [Google Docs API](https://console.cloud.google.com/apis/library/docs.googleapis.com)              | [Docs MCP API](https://console.cloud.google.com/apis/library/docsmcp.googleapis.com)         |
   | Sheets   | [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com)          | [Sheets MCP API](https://console.cloud.google.com/apis/library/sheetsmcp.googleapis.com)     |

2. _No secret._ Look at [Audience](https://console.cloud.google.com/auth/audience). It has to say **External** and **In production**.
3. **Secret.** Under [Clients](https://console.cloud.google.com/auth/clients), select **Create client**. Pick **Web application** as the type and enter `agent-tools` as the name. Tick **Use this client for an AI-powered agent**, which only says what it's for. Add this under **Authorized redirect URIs**, then select **Create**:

   ```text
   https://tools.uptonm.dev/connectors/google/callback
   ```

4. **Secret.** Copy the client ID to `GOOGLE_CLIENT_ID` and the client secret to `GOOGLE_CLIENT_SECRET`. Google shows the secret once.

Why it's done this way:

- **No logo.** It would go under **Branding**, which every uptonm.dev site shares.
- **A new client, not `home`'s.** That one is for a **Desktop app**. Google only sends a website's sign-ins to a **Web application** client.
- **In production, not testing.** While a project's status is **Testing**, [Google ends every sign-in after 7 days](https://developers.google.com/identity/protocols/oauth2#expiration). An app with fewer than 100 users doesn't need Google's verification.
- **A shared project.** One for Agent Tools alone would be better, but Google limits how many an account can have. What it means: Disconnect ends the sign-in at Google, and [Google then ends it for every client in the same project](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke). So the next time you sign in to an uptonm.dev site with Google, it asks for your approval again.
- **Google's servers for agents.** From February 1, 2027, [Google's terms](https://workspace.google.com/terms/ai-tools/) want agents to go through these, and not through its APIs. The newer tools do so already, and that's free for 5,000 requests a day for each product. The earlier ones stay on the APIs, which [Google then holds to its standard quotas](https://developers.google.com/workspace/guides/quota-usage-tiers). That's [Mike's decision](decisions.md#december-25-2026), until Google refuses them. Then one line in `packages/google/way.ts` changes it.
- **Not Google's [Personal mode](https://support.google.com/cloud/answer/15544987#personal-mode-onboarding).** It would show no warning, but it only works in a new project.

### Register GitHub

This is done: `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` are set. You only need this to replace the key or the App.

- **A new key.** **Secret.** Open https://github.com/settings/apps and select **Edit** next to the App. Under **Credentials**, **Key pairs**, select **New key**. GitHub downloads a `.pem` file, once. Save all of its text as `GITHUB_PRIVATE_KEY` and redeploy. Then delete the old key on GitHub, and the file.
- **A new App.** Make a [new GitHub App](https://github.com/settings/apps/new) with the webhook off, that only your account can install. A public one is refused, because anyone could install it. Give it these repository permissions: **Read and write** for Contents, Pull requests, Issues, Actions and Workflows, and **Read-only** for Metadata, Checks and Commit statuses. Enter `https://tools.uptonm.dev/connectors/github/callback` as the Setup URL. Give it the logo. Its App ID, which isn't secret, goes in `GITHUB_APP_ID`. Then make a key as above.

#### The rule for `main`

This is done too, for `uptonm/agent-tools`. It's under [Rules, Rulesets](https://github.com/uptonm/agent-tools/settings/rules), as **main only through pull requests**, and needs GitHub Pro in a private repo. The default branch only changes through a pull request, and nobody can delete it or overwrite its history. That counts for you as the admin too. It asks for no approvals and no passed checks.

**Only the App is on its bypass list,** because Specs saves on `main` after your yes. Two things follow:

- **With a new App, put that one on the list** in place of the old one. Until then, Specs opens a pull request instead.
- **The App could go around the rule with any commit.** So **Write file to the default branch** looks up the rules first and refuses, whoever calls it. Only Specs uses the way past.

### Register Vercel

It's an integration that isn't listed in Vercel's marketplace. Vercel only makes them in the browser. It's free: Vercel's terms say that there are no fees today, and that they may come with notice.

**Decide first** whether you accept Vercel's [Integrations Marketplace Agreement](https://vercel.com/legal/integrations-marketplace-agreement). The form asks for it, also for an integration that isn't listed, and only you can do that, not an agent.

Vercel also requires a EULA and a privacy policy. Agent Tools has a short page for each, in your name: read them before you link them. They're in `apps/mcp/app/terms` and `apps/mcp/app/privacy`.

1. _No secret._ Open the [Integrations Console](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fintegrations%2Fconsole), pick your team and select **Create**.
2. _No secret._ Fill in the form. [Vercel's docs](https://vercel.com/docs/integrations/create-integration/submit-integration) explain each field:

   | Field                                   | Value                                                                                                                                  |
   | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
   | Name                                    | `agent-tools`. It has to be unique at Vercel, so add something if it's taken                                                           |
   | URL Slug                                | the same                                                                                                                               |
   | Developer, Contact Email                | yours                                                                                                                                  |
   | Support Contact Email                   | an address that may be public. Vercel shows it on the integration's page                                                               |
   | Short Description                       | `Lets my agents and scripts work with my projects.`                                                                                    |
   | Logo                                    | the logo                                                                                                                               |
   | Category                                | **Agents**                                                                                                                             |
   | Website, Documentation URL, Support URL | `https://tools.uptonm.dev`                                                                                                             |
   | EULA URL                                | `https://tools.uptonm.dev/terms`                                                                                                       |
   | Privacy Policy URL                      | `https://tools.uptonm.dev/privacy`                                                                                                     |
   | Overview                                | `Reads and changes projects, deployments and domains, for the owner's own agents, and only as far as the owner allows each one.`       |
   | Feature Media                           | a picture of 1920 × 1080 pixels, as a PNG that isn't transparent. Vercel wants at least one                                            |
   | Redirect URL                            | `https://tools.uptonm.dev/connectors/vercel/callback`                                                                                  |
   | API Scopes, **Read and write**          | **Deployments**, **Deployment Checks**, **Projects**, **Project Environment Variables**, **Domains**, **Global Config** and **Drains** |
   | API Scopes, **Read**                    | **Teams**, **Current User** and **Billing**                                                                                            |
   | API Scopes, **None**                    | everything else, such as **Project Protection Bypass** and **Integration Resource**                                                    |
   | Webhook URL, Configuration URL          | empty                                                                                                                                  |
   | Everything about native integrations    | empty                                                                                                                                  |

   If the form asks about access tokens, pick **Issue Only Short-Lived Access Tokens**. If it asks who can see the integration, pick **Unlisted**.

3. _No secret._ Open `https://vercel.com/<team>/~/integrations/<slug>`. The team's slug is the first part of its address on vercel.com. The page has to show **Connect Account**. Don't select it yet: Agent Tools opens the same page when you select Connect. The address in Vercel's docs, `https://vercel.com/integrations/<slug>/new`, [is a 404](https://community.vercel.com/t/private-external-integration-installation-route-returns-404-for-owner-team/48176) for an integration that isn't listed.
4. _No secret._ Put the integration's slug in `VERCEL_SLUG`, and the team's in `VERCEL_TEAM`. At the bottom of the integration's settings, under **Credentials**, copy the client ID to `VERCEL_CLIENT_ID`. It starts with `oac_`.
5. **Secret.** Copy the client secret from the same place to `VERCEL_CLIENT_SECRET`.

If somebody else installs the integration on their own team, that gives them nothing. Agent Tools only saves an installation that comes back to a browser where you pressed Connect in the last 15 minutes, and only if Vercel says that it's on the team in `VERCEL_TEAM`. To use another team, change that setting, redeploy and connect again.

To replace the secret, select **Rotate Secret** under **Credentials**. The tools don't work until the new one is saved and deployed.

## Clerk

Open Connectors, choose Clerk and open the [keys page](https://dashboard.clerk.com/~/api-keys). Choose your app and **Development**. Add a secret key called **Agent Tools**. Copy it while Clerk shows it and paste it only into the Development key field on the connector page. Use a dedicated key even if you already have one in `home`. The site checks it before saving it encrypted. Production is unavailable.

## Linear

The tools act as you, with everything you can see and change in one workspace.

**Connect:** open https://tools.uptonm.dev/connectors/linear, select **Connect Linear**, pick the workspace and allow it. `home` has nothing to copy. If you saved an API key here before, it keeps working until you connect.

A new agent starts with Writes on **Allow** here, because nearly everything can be undone. Three tools are custom, and start on **Ask**: deleting an issue, deleting a document and posting a project update. Rewriting a comment isn't one of them, and Linear keeps no earlier version of it. If somebody else joins the workspace, think again about all of this: an agent's comments and documents then have readers.

These are left out on purpose: making cycles, milestones, uploading files, and deleting comments and labels.

A **default team** is optional, under **Settings** on the same page: the tools use it when you don't name one. `home` may have it: `defaultTeam`, under `linear`.

**Disconnect Linear** ends the sign-in at Linear. If an old API key is still saved here, the tools go back to using it, and that page says so. To end that key too, delete it in Linear under **Settings**, **Security & access**, **Personal API keys**. If it's the one `home` uses, `home` stops working with Linear as well.

## GitHub

GitHub shows changes made with your personal access token as yours. Other changes appear under the GitHub App. What an agent may do with them is up to you, under [Agents](#agents). `home` has nothing to copy: it used the login of the `gh` command.

**Connect:** open https://tools.uptonm.dev/connectors/github and select **Connect GitHub**. If the App isn't installed yet, GitHub asks which repos it may use. Pick **Only select repositories**, and only the ones that Agent Tools should work with. If GitHub doesn't send you back afterwards, open that page again in the same browser, within an hour. It finds the installation by itself.

**Personal access token.** Keep the installation connected. Repository notifications (including marking them read), stargazers, subscribers, authenticated-user Codespaces, user Projects, organization and user Packages, and user billing reports use this token. The account must match the installation and repository calls require a switched-on repo. Neither credential substitutes for the other. Check existing Ask and Allow settings before adding a token, especially for creating Codespaces and deleting packages.

1. In GitHub, open **Settings → Developer settings → Personal access tokens → Tokens (classic)**. Choose **Generate new token (classic)**. Set **Note** to **Agent Tools dual auth**. Choose **No expiration** or a future date. Select only `notifications`, `user`, `codespace`, `project`, `read:packages`, `write:packages`, `delete:packages` and `repo`.
2. In Agent Tools, open **Connectors → GitHub → Personal access token**. Only the owner creates the token and pastes it here. Press **Add token**. Before saving or replacing a token, Agent Tools checks the account ID against the installation and verifies the exact scopes and expiry reported by GitHub. The page shows the verified scopes and either the date or **No expiry**. For a token saved before verification was available, paste it again under **Replace token**.
3. Under **Who may use it**, give the agent Ask or Allow for the repository notifications read. Test the read on a switched-on repository. An unchecked token becomes usable after GitHub accepts it for that read. GitHub may still limit access to a particular target.
4. For an expired or rejected token, create a new one with the same scopes and use **Replace token**. To stop personal-token calls, press **Disconnect personal token**. Replacement and disconnection cancel pending requests for all personal-token tools. To revoke the old token itself, open **Tokens (classic)** on GitHub and delete it there.

GitHub retired Source Imports. No token or scope can enable those tools.

**Turn on the repos that you want.** The same page then lists every repo that the App can see, with a switch for each, and all of them are off. Agent Tools only gets to the ones that are on: the tools, Specs and Tasks alike. A repo that's new on GitHub starts off too. Up to 500 can be on, because GitHub makes no key for more. See [which repos they reach](specs/agent-identities.md#which-repos-they-reach).

**The App has a list of its own on GitHub,** and a repo has to be on both. To change that one, open https://github.com/settings/installations and select **Configure** next to the App. Under **Repository access**, change the list, then select **Save**. Two things to know:

- **A new repo isn't on it by itself.** Until you add it, the page has no switch for it.
- **Keep `uptonm/agent-tools` on it.** The site gets the CLI's releases from there, for `agent-tools upgrade` and for install commands. It has a key of its own for that, which can only read, and nothing else uses it. So the switch on the page doesn't matter for them: they go on working when that repo is off.

**When you turn a repo off,** all of its specs leave the page at once. Turn it on again, and they're back with what you had approved. **When you take it off GitHub's list instead,** the specs that you never approved leave the page with the next look. The ones that you approved stay readable for you for 30 days, and agents get none of them. If you add it again, what you approved still counts.

A **default repo** is optional, under **Settings** on the same page. `home` may have it: `defaultRepo`, under `github`. It has to be on too.

These permissions of the App are for the tools that change something:

| GitHub's permission, on **Read and write** | What the tools do with it                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Issues                                     | Open, change, label and assign issues, and comment on them                                          |
| Pull requests                              | Open and change pull requests, comment on them and review them                                      |
| Contents                                   | Merge a pull request, add and delete branches, write one file as a commit, and publish a release    |
| Actions                                    | Start, repeat and stop builds                                                                       |
| Workflows                                  | Write a file that says what a build does. GitHub refuses that without it, and everything else works |

If one is missing, the tools that need it say which, and the others go on working. The Connectors page shows it too. You add it in [the App's settings](https://github.com/settings/apps), under **Permissions & events**, and then accept it at https://github.com/settings/installations.

**Tasks** use Contents, Pull requests and Actions too. Workers merge their own pull requests once the required checks pass. The queue watches main and may take back a merge if its main branch checks fail twice. You merge pull requests that touch `.github` or come from a worker-added task or a standing security plan. If a merge that touched `.github` needs taking back, you do that too: see [Tasks](specs/tasks.md#from-a-pull-request-to-the-main-branch).

#### GitHub installation permission review

Agent Tools no longer requests these account permissions when it creates an installation token. The three named-user reads keep their App route and request only Metadata (read). GitHub allows public results without the corresponding user permission. A private profile can limit results.

| Account permission to omit | Public read                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Starring                   | [GET /users/{username}/starred](https://docs.github.com/en/rest/activity/starring#list-repositories-starred-by-a-user)       |
| Watching                   | [GET /users/{username}/subscriptions](https://docs.github.com/en/rest/activity/watching#list-repositories-watched-by-a-user) |
| Git SSH keys               | [GET /users/{username}/keys](https://docs.github.com/en/rest/users/keys#list-public-keys-for-a-user)                         |

Keep Administration for listing repository invitations. That route already uses it instead of Private repository invitations. Keep Contents and Codespaces metadata. [GitHub’s permission table](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps) lists installation token support for repository contents and the Codespaces devcontainers and machines reads. Moving calls to a personal token alone does not establish that the App cannot use a permission. The request changes above do not edit the App registration. Review any pending change on GitHub before accepting it.

To verify enrollment, use an authorized agent and check Activity for the credential used. On a switched-on repository read notifications, stargazers, subscribers, Codespaces and languages (the App check). For the installation account list user Projects, read user billing usage and list Packages. Organization Packages requires an organization installation. Enrollment compares the token user ID with the installation owner ID, so a personal account cannot verify organization access. Report that mismatch as blocked. Record a refused or unavailable target separately. A successful read does not verify a write, and a retired tool cannot be tested by adding scopes.

**Specs** uses the GitHub App’s Contents and Pull requests permissions. Under **Agent Tools → Specs**, the agent tools for publishing a draft and checking its status start Off. Set `specs_propose_change` to **Ask** to let an agent propose a change. Your first approval publishes one draft per proposal on GitHub, where people with repo access can read it and checks can run. Review the exact diff in **Specs → Changes**. **Request changes** posts your inline comments together and leaves the proposal open. **Approve** marks the reviewed draft ready. Check the latest revision before merging separately on GitHub. See [how drafts work](specs/specs-and-artifacts.md#until-its-built).

The GitHub tools have their own permissions. An agent allowed to write files can change a spec outside this workflow. **Specs → Accepted** keeps the last text you accepted. Review changes on the default branch before accepting them or putting the previous version back. At first connection, review the starting specs too.

**Rules and skills** are files in a private repo of yours, which every worker of the queue gets told about. In it, put your rules in `rules.md` at the top, at most 4,000 characters, and each skill in `skills/NAME/SKILL.md`, with a `description` line in its front matter that says when to use it. A name takes letters, digits, dots, dashes and underscores. Then:

1. Turn that repo on, as above.
2. Open **Agent Tools → Rules and skills** and press **Use this repo**.
3. Read each file and press **Accept it**. Only what you accepted reaches a run, from the next start on. To change something, write it on GitHub or ask an agent to, and accept it on the same page.
4. If your workers sign in as an agent of their own, turn on its tool **Get skill** under **Rules and skills**, so it can read a skill. It starts Off. A worker on your own sign-in can read one already.

**What asks you:** a new agent starts with Writes on **Ask**, so every change does. The preset **Builder** has Writes on **Allow**. With it, an agent does the usual work on code by itself: branches, files on them, pull requests, reviews, comments, labels, issues, running a build again, and merging. A merge or a new branch can start a deploy, and in some repos a label merges something. In Builder, these are custom, on **Ask**:

- deleting a branch
- making a release
- starting or canceling a workflow
- writing a file straight onto the default branch

What you set counts for every repo that's on, the one of Agent Tools included. The App can comment on a pull request and ask for changes, but it can't approve one. A rule that protects a branch counts for the App too, unless the rule lets it past. The one for `main` of Agent Tools does: see [The rule for `main`](#the-rule-for-main).

**Disconnect GitHub** forgets the installation here, deletes the copy of your specs, and ends what's still suggested for them. Of what you approved, it only keeps the path of each file and GitHub's ID of its text, but no word of it. So when you connect it again, a spec that's still the same counts as approved, and one that changed in the meantime has its mark. The same goes for a repo that was off, or that the App couldn't see, for more than 30 days. It also forgets which repos were on, so you turn them on again after you connect it. To uninstall the App, use https://github.com/settings/installations.

## Discord

The tools act as a bot, in the one server that you connect. They refuse every other server the bot is in, and its direct messages. To use another server, connect that one instead.

**Connect:** open https://tools.uptonm.dev/connectors/discord, select **Connect Discord** and pick the server. Do this even if the bot is already in it: that's how Agent Tools learns which server is yours. Discord asks you to allow twelve permissions, one for each thing the tools can do: see channels, read and send messages, embed links, attach files, react, mention everyone, pin messages, make threads, write in them and manage them, and manage channels.

A server that you connected before keeps working for what the bot could do then. The other tools say which permission is missing. Connect again to give it.

A new agent starts with Writes on **Ask** here. So you see the channel and the whole text before anybody in the server does. A message notifies @everyone and roles only if it's asked to, and you see that too.

These are left out on purpose: deleting a channel, changing or deleting messages that others wrote, roles, members and bans, webhooks, private threads, and searching all messages, which Discord doesn't offer to a bot everywhere.

**Disconnect Discord** only forgets the server here. To remove the bot, open the server's settings in Discord, then **Integrations**.

## Vercel

The tools look at your projects and change them. What an agent may do with them is up to you, under [Agents](#agents). `home` has nothing to copy: it used the login of the `vercel` command, which only works on that machine.

**Connect:** open https://tools.uptonm.dev/connectors/vercel and select **Connect Vercel**. On Vercel's page, select **Connect Account**, then **All Projects**. If you pick only some projects, the tools don't see the others. If Vercel opens a window for this, leave it open until it closes by itself: people report that Vercel undoes the installation otherwise. Then go back to the page on Agent Tools. You have 15 minutes for all of this. Vercel shows every permission that the integration asks for. The tools use these:

| Vercel's permission           | To look                                                         | To change                                                              |
| ----------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Deployments                   | List deployments, and show their details and build logs         | Build one again, take it live, go back to an earlier one, stop, delete |
| Projects                      | List projects, and show their details and domains               | Add, change, pause and delete projects, and give them domains          |
| Project Environment Variables | List their names, and where they count                          | Add new ones, and change and delete those                              |
| Domains                       | List the team's domains, and check whether each is set up right | Give a project a domain, and take it away                              |
| Teams                         | Show which team is connected                                    | nothing                                                                |

- **A new agent starts with Writes on Ask,** so you approve every change. The page shows what is there now and what would change.
- **The value of an environment variable never comes back.** An agent sees that there is one, and never what it says. When an agent sets one, you see its name and how long the value is, and Activity doesn't keep more either. Unless it's for development, nobody can read it on Vercel afterwards.
- **Agent Tools only changes the variables that it made itself.** Vercel allows an integration nothing more with [this permission](https://vercel.com/docs/integrations/install-an-integration/manage-integrations-reference). The list may also leave out the others. So a variable that you or another integration made, you change on Vercel. The permission **Global Project Environment Variables** would open all of them, with their values, in every project. Agent Tools doesn't ask for it.
- **The Vercel connector protects the project that Agent Tools runs in.** It recognizes it by its own address. [Artifact storage provisioning](#provision-artifact-storage) is a separate tool that can add only its four variables to that project, after your approval.

Nothing has to be renewed. Agent Tools saves which installation is yours, and no token. It asks Vercel for a new one with each call, and Vercel ends that one after an hour.

A **default project** is optional, under **Settings** on the same page. `home` may have it: `defaultProject`, under `vercel`.

**Disconnect Vercel** only forgets the installation here. To change the projects or to remove the integration, open **Integrations** in Vercel's dashboard and select **Manage** next to it. Vercel may then delete the variables that your agents added, because they belong to the integration. It says so for one that was turned off for 30 days. Once it's removed there, the tools say to connect again. If Vercel's page has no **Connect Account** when you press Connect, the integration is still installed. Remove it there first.

If you saved an access token here before, it keeps working until you connect. After **Disconnect Vercel**, the tools go back to using it, and that page says so. To end the token too, delete it at https://vercel.com/account/tokens.

### Without the button

While the server has no [integration at Vercel](#register-vercel), the page asks for these instead:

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

Such a token can't be read-only: it can change the team's projects, and so can the tools.

## Google

Gmail, Calendar and Drive share one connector and one sign-in.

**Connect:** open https://tools.uptonm.dev/connectors/google, select **Connect Google** and pick your account. `home` has nothing to copy: its sign-ins can't be used here.

1. Google says it hasn't verified this app, because it's your own. Select **Advanced**, then **Go to … (unsafe)**. The name there is the project's, and not agent-tools.
2. Tick every box, then select **Continue**. A box you leave empty only turns off the tools that need it, and that page says which. To add it later, select **Connect again** there.

What the boxes allow:

| Google's permission    | What the tools do with it                                       |
| ---------------------- | --------------------------------------------------------------- |
| `gmail.modify`         | Read, write, send, label, archive and trash mail                |
| `gmail.settings.basic` | Create and delete filters                                       |
| `calendar.readonly`    | Read calendars and events                                       |
| `calendar.events`      | Plan, change and delete events, and answer invitations          |
| `drive`                | Read, make, change, share and trash files, also Docs and Sheets |

What an agent may do with it is up to you: see [Agents](#agents). Gmail, Calendar and Drive are three rows there. A new agent starts with Gmail and Drive off, and with Calendar's Writes on **Ask**. The preset **Assistant** has all three, and asks before every change. Google sometimes asks by itself, also about a tool that's on Allow. Then you answer that one too, on the same page. With the CLI, it asks in the terminal. Scripts and agents usually run commands without a terminal. Then the call stops, and nothing is changed.

A few things are refused on purpose: a new file in a folder that others can open, and formulas in a sheet, because one can send data to somebody else.

If you connected before December 24, 2026, `drive.readonly` is allowed instead of the last two. Everything you had goes on working with it. For the tools that change events and files, select **Connect again** on the same page. Don't disconnect first: that ends the sign-in at Google.

You need to connect again after you change your Google password, because that ends every sign-in that includes Gmail, or after six months without use.

**Disconnect Google** ends the sign-in at Google. Do that first to use another account. The next time you sign in to an uptonm.dev site with Google, it asks for your approval again.

## Spotify

[Spotify's developer policy](https://developer.spotify.com/policy) forbids building an AI agent or assistant with its service, and Mike decided on December 24, 2026 to use it anyway.

If Spotify blocks the app one day, its tools and its page say so. Everything else goes on working, and so does the next deploy.

**Connect:** open https://tools.uptonm.dev/connectors/spotify and select **Connect Spotify**. Controlling what's playing needs Premium, and Spotify has to be open on some device.

| Spotify's permission                                     | What it's for                                             |
| -------------------------------------------------------- | --------------------------------------------------------- |
| `playlist-read-private`, `playlist-read-collaborative`   | List your playlists, and the tracks of a playlist         |
| `playlist-modify-private`, `playlist-modify-public`      | Make playlists, which are always private, and change them |
| `user-library-read`, `user-library-modify`               | List, save and remove songs and albums                    |
| `user-follow-read`, `user-follow-modify`                 | List, follow and unfollow artists                         |
| `user-read-playback-state`, `user-modify-playback-state` | See and control what's playing, and where                 |

If you connected before December 24, 2026, everything you had goes on working. For the rest, select **Connect again** on the same page.

Spotify ends every sign-in after six months. The tools then say to connect it again.

## Cloudflare

The tools read and change what somebody with a few domains uses: DNS, redirects, firewall rules, tunnels, Cloudflare Access, Pages and email routing. There's no key to paste, and `home` has nothing to copy.

**Connect:** open https://tools.uptonm.dev/connectors/cloudflare and select **Connect Cloudflare**. Cloudflare asks which account, and shows 83 permissions. Six are needed. If one of those is missing, nothing is saved, and the page names it.

The other 77 are optional. The tools use 23 of them today, and one that you left out only stops the tools that need it: they say which one is missing. The rest are for tools that come later, so that you won't have to connect again. The saved sign-in may do whatever you allow here, so leave out what you never want it to have.

If you allowed all 83 before, there's nothing to do for the newer tools.

An **account** is optional, under **Settings** on the same page. Only needed when you allowed more than one.

**Disconnect Cloudflare** ends the sign-in at Cloudflare too. You can also end it at https://dash.cloudflare.com/profile/access-management/authorization.

The six that are needed:

| Cloudflare's permission     | What the tools do with it                                                          |
| --------------------------- | ---------------------------------------------------------------------------------- |
| Zone Read                   | List zones, and see which account they're in                                       |
| DNS Write                   | Read, create, change and delete DNS records                                        |
| Cloudflare Tunnel Read      | List tunnels, with their status and routes                                         |
| Access: Apps Read           | List Access applications                                                           |
| Access: Policies Read       | List their policies                                                                |
| Access: Service Tokens Read | List service tokens, with the day they expire. Cloudflare never shows their secret |

The optional ones that a tool uses:

| Cloudflare's permission             | What the tools do with it                                               |
| ----------------------------------- | ----------------------------------------------------------------------- |
| Dynamic URL Redirects Read, Write   | List, create, change and delete redirects                               |
| Zone WAF Read, Write                | The same for a zone's own firewall rules                                |
| Zone Settings Read, Write           | See and change a zone's settings, and turn development mode on          |
| Cache Purge                         | Clear the cache                                                         |
| Cloudflare Tunnel Write             | Add, change and remove a tunnel's routes                                |
| Access: Apps Write                  | Create, change and delete Access applications                           |
| Access: Policies Write              | The same for policies                                                   |
| Access: Service Tokens Write        | Let a service token last longer, and delete one                         |
| Access: Audit Logs Read             | See who tried to get past Access                                        |
| Pages Read, Write                   | List sites and deployments, read a build's log, deploy, and go back     |
| Email Routing Rules Read, Write     | List, create, change and delete email rules, and the one for other mail |
| Email Routing Addresses Read, Write | The same for the mailboxes that mail goes on to                         |
| Account Analytics Read              | See how much a zone is visited, and who the firewall stopped            |
| SSL and Certificates Read           | List certificates                                                       |
| Registrar Domains Read              | See when a domain that was bought at Cloudflare ends                    |
| Workers Metadata Read-Only          | List Workers                                                            |
| Workers R2 Storage Read             | List storage buckets, not their files                                   |

**What asks first:** every change needs `--confirm`. Without it, the tool shows what it would change, as it is and as it would be. A new agent starts with Writes on **Ask**, so each one waits for you too.

**What the tools always refuse:**

- A change to something that Agent Tools needs itself: the addresses it answers at, the one for signing in, and Home Connection with its tunnel, its Access application and its service token. Do those in Cloudflare's dashboard.
- A setting or a rule for a whole zone that could cut off one of those addresses. A new firewall rule leaves them out.
- A DNS record, redirect, route or email rule that clashes with one that's there.
- A change to a redirect or firewall rule that was written by hand in the dashboard. The tools can delete one, but not in a zone with an address that Agent Tools needs.
- A route in a tunnel that takes its routes from a file on the machine.

For the first two, the server has to know its own address. In the Vercel project's settings, under **Environment Variables**, **Enable access to System Environment Variables** has to be on. While it's off, the tools refuse every change that could break an address, and every change on Vercel, and say so.

### Provision artifact storage

1. In Cloudflare, open **Manage account**, **OAuth clients**, and the Agent Tools client. Add **Account API Tokens Edit** (`account-api-tokens.write`) and **Workers R2 Storage Bucket Item Edit** (`workers-r2-bucket-item.write`). Leave **Required** off for both. The Cloudflare account role needs to allow account token provisioning.
2. On the Agent Tools **Cloudflare** connector page, turn on **Artifact token provisioning** in **Settings**, save, and choose **Connect again**. In Cloudflare's consent screen, choose the account with `agent-tools-artifacts` and approve both scopes. Keep **Workers R2 Storage Read** granted so Agent Tools can find the bucket.
3. In Vercel, give the Agent Tools integration access to the `agent-tools` project, with **Read and write** for **Project Environment Variables**. Enable access to **System Environment Variables** in that project's settings so the deployment can verify its own project ID.
4. In Agent Tools, open Akira's permissions and set **Provision artifact storage** under **Infrastructure → Artifact storage** to **Ask**. Approve its request in **Approvals**. Check the four variable names, environments and lengths there or in **Activity**. The values take effect with the next Vercel deployment.
5. After the call succeeds, return to the **Cloudflare** connector page. Turn off **Artifact token provisioning** and save. Select **Disconnect Cloudflare** to revoke the sign-in that can create tokens, then connect Cloudflare again with its regular permissions.

If a run is interrupted, Agent Tools checks for its token and variables and retries cleanup. Keep the Cloudflare sign-in that started the run and keep both connectors' provisioning permissions until cleanup finishes. If a variable already exists, the tool refuses to replace it. Vercel keeps existing Secret values write-only.

If cleanup stays pending, look in Cloudflare for the `Agent Tools artifacts` attempt name shown in the error or a token made at that time. If Agent Tools could not verify the original value, check which token belongs to the attempt before removing it. If you reconnected, let cleanup see the original token under the new sign-in before you remove it. If you removed it first, cleanup can still finish when Cloudflare rejects the saved original value and the token is absent from both details and the list. If Agent Tools has no saved value and the new sign-in never saw the original token, cleanup stays pending until Cloudflare can confirm its absence.

## T3 Code

T3 Code runs your coding agents on a machine of yours. The queue uses this connection to start workers. On **Agents**, open **T3 Code** and pick which API tools each agent may use. They all start Off.

**Where its address is:**

1. In T3 Code, on the machine that it runs on, open **Settings**, then **Sharing & access**, and turn on **T3 Connect**. Without it, only that machine itself can reach T3 Code. The machine also has to be awake whenever something should start.
2. On the same page, copy the **MCP URL**. It starts with `https://` and ends in `/mcp`. If it says `localhost`, T3 Connect is still off.

Agent Tools only takes an address like that one: no IP address, no other port, and nothing on your home network. It asks there first whether it's T3 Code, before it sends anything secret.

**Connecting** opens T3 Code's own page, which asks how much Agent Tools may do there. Pick **Auto**. Every worker can then change files, run commands, push code and open pull requests on that machine without asking you. A check that comes with its model stops most of what looks dangerous, but not everything: see [how T3 Code does it](specs/starting-work.md#how-t3-code-does-it). If that machine is signed in to GitHub, workers can merge approved work after its required checks pass. Owner-only changes still wait for you. With **Read only** nothing could be started, so Agent Tools refuses it. T3 Code has no smaller access that's only for starting threads.

### Scheduled tasks during a cordon

An Agent Tools machine cordon holds starts from its queue and its T3 Code launch and send tools. T3 Code's own scheduled tasks can still start on a cordoned machine. T3 Code 0.1.18 offers a gate script on each timed task. A script that exits nonzero advances the next run and logs the skip in the server log. The Scheduled tasks list keeps the previous run status. A machine-wide dispatch gate and visible skip status are tracked in [T3 Code Ideas](https://github.com/pingdotgg/t3code/discussions/66917) and [UPT-404](https://linear.app/uptonm/issue/UPT-404).

### Entries for workers

Workers don't run on your own entry for Claude or Codex, because that one brings the connectors of your account there, such as Gmail. They need one of their own next to it, once on each machine. Your threads keep yours.

In T3 Code, under **Settings**, **Providers**, add:

| Provider | Instance ID           | What to set                                                                                                                                                                                                                                                          |
| -------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude   | `claudeAgent-workers` | Two environment variables: `ENABLE_CLAUDEAI_MCP_SERVERS` is `false`, and `CLAUDE_CODE_DISABLE_ARTIFACT` is `1`. Launch arguments: `--settings '{"deniedMcpServers":[{"serverName":"claude-code-remote"}]}'`, because that one can read what your cloud sessions said |
| Codex    | `codex-workers`       | Launch arguments: `--disable apps`                                                                                                                                                                                                                                   |

Leave the rest empty, so they use the sign-ins that are there. The ID has to be exactly that: your own entry's, with `-workers` after it. Your order of models on Tasks stays as it is.

### What the sign-in can do

**Whoever has this sign-in can start agents on that machine and read every thread there.** It can also merge pull requests that T3 Code can. So it's encrypted like every other sign-in, and only ever goes to T3 Code itself. T3 Code has just this one, so a worker that you approve can use the access it has on that machine.

Starting, messaging or configuring a worker, and answering a worker's question, requires your approval each time. The request shows the worker's project, thread and model by name, its mode, and the message or question and answer in full. Changes to a thread require a worker entry and a mode below Full access. Pairing, machine settings, attachments and starting schedules stay in T3 Code. Approvals to pause or delete a schedule or stop a workflow show its name.

It ends after 30 days, and T3 Code has no way to renew it. Then you connect again. To end it earlier, disconnect it, or remove it in T3 Code under **Settings**, **Sharing & access**.

### Cached T3 Code provider limits

`t3_usage_limits` is Off for every agent. Home Connection on the machine at home reads cached limits from the machine with T3 Code. Update the running T3 Code server to v0.1.18 or newer and use the matching `t3` executable. [T3 Code usage commands](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/user/usage.md#read-usage-from-the-cli)

On the machine with T3 Code, install Python 3 and copy [the usage script](../scripts/t3-usage-on-vm.py) to `/usr/local/libexec/agent-tools-t3-usage.py`, owned by root. The script runs `t3 usage limits` as T3 Code's Unix user using the command's temporary one-minute read session. It sends only the quota rows, with their original checked times. T3 Code may group several instances that use one subscription under a single label.

The report labels each quota row with a stable alias such as `Instance 1` or `Instance 2`. The machine with T3 Code keeps the alias lookup in its private systemd state directory. The aliases survive a change in report order or display name. The report describes quota windows by their kind and duration where reported.

Save this as `/etc/systemd/system/agent-tools-t3-usage.socket` on the machine with T3 Code. Use its private IPv4 address for `<SERVER_IP>`, an available TCP port for `<PORT>`, and the IPv4 address that the machine at home connects from for `<CLIENT_IP>`.

```ini
[Socket]
ListenStream=<SERVER_IP>:<PORT>
Accept=yes
IPAddressDeny=any
IPAddressAllow=<CLIENT_IP>/32

[Install]
WantedBy=sockets.target
```

Save this as `/etc/systemd/system/agent-tools-t3-usage@.service`. Use the same `<CLIENT_IP>` in `ExecCondition`, T3 Code's Unix user for `<SERVICE_USER>`, and the absolute path to the matching `t3` executable. If the server has a custom data directory, append `--base-dir /absolute/path` to `ExecStart`.

```ini
[Service]
Type=exec
User=<SERVICE_USER>
ExecCondition=/usr/bin/test "${REMOTE_ADDR}" = <CLIENT_IP>
ExecStart=/usr/bin/python3 /usr/local/libexec/agent-tools-t3-usage.py /absolute/path/to/t3
StateDirectory=agent-tools-t3-usage
StateDirectoryMode=0700
StandardInput=socket
StandardOutput=socket
StandardError=null
RuntimeMaxSec=38s
NoNewPrivileges=yes
```

1. On the machine with T3 Code, run `sudo systemctl daemon-reload` and `sudo systemctl enable --now agent-tools-t3-usage.socket`. Keep the listener on the private network and allow connections only from the machine at home.
2. On the machine at home, run `agent-tools home-connection upgrade` once the release with this tool is available.
3. On **Connectors → T3 Code**, connect T3 Code as above and save `<SERVER_IP>:<PORT>` under **Usage socket address**, using the values from the socket unit.
4. On **Agents**, open the agent that you choose, expand **T3 Code**, and set **Read cached usage limits** to **Allow**.

### T3 Code usage history

For the owner's Usage page, the same relay runs `t3 usage cost` for the selected 7 or 30 days in UTC, using the command's temporary one-minute `diagnostics:read` session. The command revokes the session when it finishes. The relay saves only the aggregate report in its private state directory and reuses a fresh report for 15 minutes. When T3 Code is still refreshing a source, the relay tries once more after five seconds if there is time. The page shows any provisional report as stale and the next request checks again. If the command fails, the relay returns the last report for that range with its original dates and checked time. To extend an existing limits install, replace the script, apply the service settings above and run `sudo systemctl daemon-reload`.

The history covers providers allowed under **Show in Usage** in that T3 Code environment. It contains distinct session counts by provider, daily model and provider totals, and cache savings where T3 Code could price them. Costs are API-equivalent USD estimates. Daily and model buckets omit session counts because a session can appear in several of them. Other T3 Code environments are outside this socket's coverage.

## Home Connection

Local tools, such as Home Assistant's, run on a machine at home. The hosted app reaches it through Home Connection, which is a Cloudflare Tunnel. Two locks protect it: a Cloudflare Access service token, and a token of our own that only the two sides know. Everything sent is also encrypted with ours, so Cloudflare can't read the connectors' keys.

You need:

- A Linux machine that is always on and can reach the devices, x64 or arm64, with Debian, Ubuntu or a system made from them, such as Raspberry Pi OS. For another one, there's [the way by hand](#home-connection-by-hand).
- A domain on Cloudflare, and [the server's Cloudflare client](#register-cloudflare). The Connect button isn't needed.
- Cloudflare's Zero Trust, which locks the address. If your account has never used that, open **Zero Trust** in the [Cloudflare dashboard](https://dash.cloudflare.com/) once. It asks for a team name, a plan and [payment details](https://developers.cloudflare.com/cloudflare-one/setup/), and the free plan is enough.

### Set it up

[Install the CLI and sign in](#install-the-cli-and-sign-in) on that machine, as your own user. Then run:

```sh
agent-tools home-connection install
```

It looks first, shows what it will make, and asks. After that, sudo may ask for your password. Then it gives you a link, which you can open on any device:

1. **The sign-in.** The service gets one of its own, so that it doesn't use yours. Check the code and press **Connect**.
2. **The Home Connection page.** If that page then shows **Go on to Home Connection**, press it. Otherwise open the second link that the command shows. It shows what will be made on Cloudflare: a service token, an Access application, a tunnel and a DNS record, all with the same new name. They're free. Select **Sign in to Cloudflare**, and allow what Cloudflare asks. This sign-in may change more than the tools may, so it's a separate one. It's used for this one run and then ended.

The address is `home-connection.<your domain>`: in the domain that Agent Tools is in, or else in the only one you have on Cloudflare. If neither is clear, or that address is taken, nothing is made, and the page asks for another one. To choose it yourself from the start, select **Change**. It has to be directly under the domain: Cloudflare's free certificates don't cover `home.connection.<your domain>`.

The command waits, and says when Home Connection is online. That takes a few minutes. If a step fails, it says which one and why. What's done stays, and running it again goes on from there.

The address is locked before it exists, and leads nowhere until the lock was seen to work. You never see the two secrets, and neither is ever in a command or a log.

### If something goes wrong on the page

It says what:

- **A step failed.** What the run had made is deleted again. Start again.
- **Cloudflare doesn't allow this sign-in to use Access.** Most likely, Zero Trust was never set up in the account. Open it at https://one.dash.cloudflare.com, choose a team name and a plan, then start again. If it's there already, your role in the account doesn't allow it.
- **It couldn't clean up, or was cut off, or Cloudflare didn't say how a step went.** The page shows the name of what may still be there. The next setup deletes that first, and shows it in the plan. It only knows its own things, by the ID that Cloudflare gave them or by their random name, so it never touches anything else.
- **Nothing was deleted, because something changed.** You've used the setup's things for something else, such as another address on its tunnel, another policy on its application, or its service token for another application. Undo that. Or select **Forget them**, and delete them in Cloudflare's dashboard yourself.
- **The sign-in may still be active.** Nobody has it any more, but it's better ended: use the link on the page. Otherwise it runs out by itself. Cloudflare's docs don't say how long that takes. It tells the app at each sign-in, and the page shows the time.
- **Not finished.** Cloudflare is ready, but the machine doesn't open its tunnel. Run `agent-tools home-connection install` there again: it repairs what's missing, starts the service again, or says what's wrong.
- **Cloudflare refuses the service token although it's right.** Look at **Security**, **Events** in the dashboard. Its bot protection may be blocking the hosted app, and then needs an exception for this address.

### The commands

Each starts with `agent-tools home-connection`.

| Command     | What it does                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| `install`   | Sets it up. Run again, it repairs what's missing and leaves the rest alone. `--dry-run` stops after the plan |
| `status`    | Says what works, what doesn't, and what to do about it                                                       |
| `upgrade`   | Brings it to the newest release. The service finishes its running calls first, then starts again             |
| `logs`      | Shows the last lines of the service. `--follow` goes on with new ones                                        |
| `uninstall` | Takes away what `install` made, and nothing else. It says what stays at Cloudflare                           |

- **For scripts and agents:** without a terminal, `install` and `uninstall` need `--yes`, and sudo has to work without a password. `--json` prints a line of JSON for each thing. The exit code is 0 when it works, 1 when it doesn't or nothing was changed, and 2 when you have to go on at the website.
- **What it made** is listed in `/etc/agent-tools/home-connection.json`, which only root can change. `uninstall` goes by that list. It keeps a file that was changed since, and says so.
- **If you set it up by hand before**, `install` finds that and says what it found. It changes nothing without `--use-existing`. With that, it uses what's there as it is and adds what's missing. `uninstall` never takes away what you made yourself.

### Afterwards

- **To check Home Connection**, open its page. The path shows which local connectors answer and how long their checks took through the tunnel. **Check now** refreshes the path. The availability bar and events use observed checks in UTC. Gaps show as **No data**, and the uptime percentage uses the time covered by checks.
- **If Home Connection is offline**, the path shows when checks stopped answering and which devices are unreachable. The page lists local requests still waiting for your approval. Check that the machine at home is on and its Cloudflare Tunnel is running, then use **Check now**.
- **To update the machine**, run `agent-tools home-connection upgrade` on it. It never updates itself. `agent-tools upgrade` only updates your own CLI. The Home Connection page says when the machine is older than the app. Until you update, tools it already has keep running the way they did in its version, and a tool it doesn't have fails with `home_box_outdated`.
- **To replace the Cloudflare token**, which lasts a year when the page made it, make a new one [by hand](#make-the-tunnel-by-hand) and add it to the application's policy. Under **Connection keys**, select **Replace…** on the Cloudflare row and enter the new token. After it works, delete the old one on Cloudflare.
- **To replace the Agent Tools token**, select **Replace…** on the Agent Tools row and confirm. The machine picks up the new one by itself.
- **To start over, or for another machine or address**, open **Remove Home Connection…** and select **Remove Home Connection**, then set it up again. What the page made on Cloudflare stays there until then, and the next setup deletes it first. There's nothing to do on the machine: within a minute or two it notices that its tunnel is gone, and opens the new one.
- **If the machine is lost**, revoke it on the Machines page, and delete the tunnel and the service token on Cloudflare. No connector's key was ever saved on it.

## Find a device at home

Home Assistant, Beszel, Uptime Kuma, UniFi and UniFi Protect are each found for you on their own page under [Connectors](https://tools.uptonm.dev/connectors/add), with **Find … for me**, or with **Find it** next to the address. Once Home Connection works, its page has a **Find** button for each that isn't connected yet. The machine at home then asks the up to 254 addresses next to its own whether the service is there, for at most 10 seconds. It sends no key or password, and never searches unless you press the button.

- It finds a service only on that machine's own network and on its usual port. Otherwise, type the address in.
- If the page says that a device made its own certificate, go on only if you know that the device is yours.
- When you change an address, enter the key again or sign in again too. The saved one never goes to a new address.
- Before the machine sends a key or password, it checks that the right service answers. If a tool says that something else answers at the address, nothing was sent.

## Home Assistant

It needs Home Connection, so set that up first, and update the machine at home if the Home Connection page says it's older. There's no key to copy and nothing to register. A token that you saved here before keeps working until you connect.

1. Open https://tools.uptonm.dev/connectors/assistant and select **Find Home Assistant for me**, or type its address. `home` has it: `url`, under `assistant`. Both the machine at home and the browser you're using have to be able to open it, so do this at home.
2. Check that the address is yours, and go on. If it made its own certificate, the page says so first.
3. Select **Open Home Assistant** and sign in there. It brings you back by itself. The tools can then do whatever that user can. Changing a state, templates, the error log and the list of rooms need an administrator.
4. If you had made a token in Home Assistant just for this, delete it once the page says that it works: your profile, **Security**, **Long-lived access tokens**. Leave the one that `home` uses.

Home Assistant ends a sign-in that wasn't used for 90 days. Its page then asks you to sign in again. After you change the address, sign in again too: a sign-in never goes to another address than the one it was made at. If you still use an old token, the page first asks whether to forget it.

A new agent starts with Reads and Writes on **Allow** here. It can switch lights, start a scene, send a notification and keep a list, such as the one for shopping, without asking. Five tools are custom, and start on **Ask**: locks, covers such as the garage door, running a script, starting an automation, and calling any other service. Reads show the cameras and who's at home.

These are left out on purpose: turning an alarm system on or off, notifications that ring through a phone's silent mode or carry a link, and changing or deleting events in a calendar.

## Beszel

It needs Home Connection, so set that up first.

Open https://tools.uptonm.dev/connectors/beszel and go through its steps:

1. **Where it is.** Select **Find Beszel for me**, or type its address. `home` has it: `url`, under `beszel`.
2. **Sign in.** Enter the email and password of your Beszel user. `home` has them: `email`, under `beszel`, and as a secret `beszel:password`. If your hub has two-factor sign-in, it mails you a code, and the page asks for that next.

The password goes to Beszel once, through the machine at home, and is never saved. What's kept is the token that Beszel gives for it, which lasts a week. Agent Tools renews it every few days by itself. It ends when you change your password, or when Home Connection was off for longer than that. The page then asks you to sign in again. **Disconnect** forgets the token here. Only a new password ends it at Beszel before its time.

If you had saved the password here before, it keeps working. The page asks you to sign in once more, and then forgets it.

Use the user `home` signs in with. Beszel shows alerts only to the user who set them up, so a new user would see no alerts, and no systems either until each one is shared with it.

It has to be a user with a password. One that signs in through another service can't be used.

A new agent starts with Writes on **Ask** here, so it asks before every change. Before you set one of these to Allow, know what it does:

- Changing or deleting an alert, and quiet hours: Beszel then tells you less. A request shows quiet hours in UTC.
- Adding, pausing or deleting a machine. Deleting one takes its history and alerts along.

Changing machines takes a user that isn't read-only in Beszel. Alerts and quiet hours work with any user, and are only that user's. Adding a machine only tells the hub to look for it: Beszel's agent still has to be installed there.

One thing is left out on purpose: where Beszel sends its notifications.

## Uptime Kuma

It needs Home Connection, so set that up first.

Open https://tools.uptonm.dev/connectors/uptime-kuma and go through its steps:

1. **Where it is.** Select **Find Uptime Kuma for me**, or type its address. `home` has it: `url`, under `uptime-kuma`.
2. **Sign in.** Enter your username and password. `home` has them if it signs in: `username`, under `uptime-kuma`, and as a secret `uptime-kuma:password`. If you have two-factor sign-in, enter the code from your authenticator app too.

The password goes to Uptime Kuma once, through the machine at home, and is never saved. What's kept is the token that Uptime Kuma gives for it. That one lasts until you change your password. The page then asks you to sign in again. **Disconnect** forgets the token here. Only a new password ends it at Uptime Kuma.

If you had saved the password here before, it keeps working. The page asks you to sign in once more, and then forgets it.

Signed in, agents see every monitor live, with the reason for each failed check and the certificates. **A public status page** shows only the monitors on it, up to five minutes late, and works without an account: open **No account?** in the second step and enter its name. It's also the only place with incidents, so you may want both: enter the name under **Settings** once you're signed in. To make a page: in Uptime Kuma, open **Status Pages**, select **New Status Page**, then add a group and its monitors, and save. Its name is the last part of its address: `home`, for `/status/home`. `home` has it: `statusPageSlug`, under `uptime-kuma`.

This was written for Uptime Kuma 1.23 and 2.x. To read another version, turn on **allow an untested version** under **Settings**. `home` may have that on: `allowUnsupported`, under `uptime-kuma`. Changes never work on another version.

A new agent starts with Writes on **Ask** here, so it asks before every change. Before you set one of these to Allow, know what it does:

- Adding, changing, pausing or deleting a monitor. A new one tells the notifications that are on by default.
- Planning or deleting maintenance. Uptime Kuma tells nobody about its monitors in that time.
- Putting an incident on a public status page or taking it down, because everyone who can open the page sees it.

Every change takes a sign-in. A status page alone isn't enough. A new monitor can check a web page, a text on one, a ping or a port.

These are left out on purpose: maintenance that repeats, tags, and changing status pages or notifications.

## UniFi

It needs Home Connection, so set that up first.

Open https://tools.uptonm.dev/connectors/unifi and go through its three steps:

1. **Where it is.** Select **Find UniFi for me**, or type the address of your console, which is usually your router. The machine at home looks whether UniFi answers there. Most consoles have a certificate of their own, and you say yes to that once.
2. **Get the key.** Select **Open UniFi**. The console opens in a new tab, on the page that makes keys. Your browser warns you about the console's certificate first. Sign in as the console's owner or as a Super Admin: other admins may not see the page. Select **Create New API Key**, name it `agent-tools`, and copy it. UniFi shows it once.
3. **Bring it back.** Go back to the first tab and select **Paste and connect**. Nothing is saved unless the key works.

If the console shows another page in step 2, it has an older version: open **Network**, then **Settings**, **Control Plane**, **Integrations**. It has to be the console's own address. A key from unifi.ui.com doesn't work there.

The key can do what the admin who made it can do. With a read-only key, agents can look but not change anything.

`home` has a key too, as a secret: `unifi:apiKey`. With a new one you can revoke this one alone. If your console has more than one site, enter the name of the right one under **Settings** once UniFi is connected. `home` may have it: `site`, under `unifi`. Leave it empty for `default`.

The same key usually opens Protect too, if the console runs both. Protect's page then offers to use it with one press.

**What the tools can change:** firewall policies, port forwards, Wi-Fi networks and their passwords, fixed IP addresses, names at home, switch ports, devices, clients and guests. Every change needs `--confirm`. A new agent starts with Writes on **Ask**, so each one waits for you too.

**What they always refuse:** a change that would take the machine with Home Connection off the network or close a way it needs, and one to the port that a switch is itself connected through. If they can't tell which client that machine is, they say so before you agree. A Wi-Fi password never comes back from a tool.

Some of these use the part of UniFi that has no official API, such as Wi-Fi and port forwards. If your console doesn't take the key for one of them, that tool says so and the others keep working. To try it without changing anything, start with `unifi_locate_device`: it makes a device's light flash.

## UniFi Protect

It needs Home Connection, so set that up first.

Protect has two ways in. An **API key** is enough for cameras, pictures, lights, sensors, chimes, a doorbell's message and the alarm. A **local user** adds what the official API doesn't have: past events and detections, smart locks, permission groups, ringtones, a camera's infrared and flood light, and turning a camera in steps. Use the key, and add the user if you want those too. A connection with only a user, from before there was a key, keeps working for all it did.

Open https://tools.uptonm.dev/connectors/protect. If UniFi is connected on the same console, select **Use UniFi's key**, and that's all. It's tried first, and nothing is saved unless it works. Otherwise there are three steps:

1. **Where it is.** Select **Find UniFi Protect for me**, or type the console's address. `home` has it: `url`, under `protect`.
2. **Get the key.** Select **Open UniFi Protect**. The console opens in a new tab, on the page that makes keys, after your browser's warning about its certificate. Sign in as the console's owner or as a Super Admin, name the key, and select **Create API Key**. If the page isn't there, look under **Settings**, **Control Plane**, **Integrations**.
3. **Bring it back.** Copy the key, go back to the first tab and select **Paste and connect**.

To add the local user, enter its name and password under **Settings** once Protect is connected. `home` has them: `username`, under `protect`, and as a secret `protect:password`.

A separate user can be removed without breaking `home`. To make one:

1. Open the console by its own address, such as https://192.168.1.1. It can't be done from unifi.ui.com.
2. Open **Admins & Users** and add an admin.
3. Turn on **Restrict to local access only**, and enter `agent-tools` and a new password. A Ubiquiti account won't work here, because it asks for a second factor.
4. For Protect, pick **Full Management**. **View Only** is enough if you don't want the tools that move cameras or switch their lights.

With both, the key makes every change it can, and the user does the rest. Lists come from the user, because Protect tells them more, such as when a camera last saw something move.

A new agent starts with everything **Off** here. With Reads on Allow, it sees every camera's picture.

These are left out on purpose: unlocking doors, deleting recordings, turning off a camera's microphone for good, which can't be undone, and creating or changing alarm profiles, users and permission groups.

## Sonos

It needs Home Connection, so set that up first. Sonos has no key: anything on your network can control the speakers.

| Field          | Where it comes from                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| speaker subnet | `home` has it on the machine it runs on: `subnet`, under `sonos`. Needed when the speakers are on another network than the machine at home |

The subnet is where the machine at home looks, so it has to be right for that machine and not for your laptop. If you leave it empty, it asks its own network with multicast, which stops at routers and doesn't get out of most containers. If the speakers have a fixed address, enter one speaker's address instead: that is the fastest.

If a firewall is between them, let these through:

1. From the machine at home to the speakers: TCP port 1400.
2. From the speakers to that machine, only for `sonos notify --file`: TCP ports 32768 to 60999. The speaker fetches the sound from there, on a port that is open only while it plays and only to that speaker. With `ufw`: `sudo ufw allow proto tcp from <subnet> to any port 32768:60999`.

A new agent starts with Reads and Writes on **Allow** here, so nothing asks you first, also not playing a link, saying something out loud or changing an alarm. To hold one of these back, open Sonos on the agent's page and set that one tool to Ask. An alarm plays Sonos's chime or one of your favorites.

To say something out loud, make the sound first. The first command runs on the machine you call it from:

```sh
agent-tools tts synthesize-speech --text "Dinner is ready" --out dinner.mp3
agent-tools sonos notify --room Kitchen --file dinner.mp3 --confirm
```

## Graphite and text to speech

These run on the machine you call them from, not in the hosted app, so there's nothing to save. Each machine needs the programs behind them:

| Command    | macOS               | Debian or Ubuntu             |
| ---------- | ------------------- | ---------------------------- |
| `tts`      | `brew install lame` | `apt install espeak-ng lame` |
| `graphite` | Graphite's `gt`     | Graphite's `gt`              |

For `gt`, follow https://graphite.com/docs/install-the-cli and then run `gt auth`. Run `gt init` once in each repository.

The extra commands for both programs require a named agent's CLI sign-in or the
Unnamed agent on a Guarded machine. In **Agents**, open **Graphite** or **Text to
speech** and choose a setting for the tool. Each new command starts Off, even
when its column is on. Run `agent-tools graphite` or `agent-tools tts` with
that sign-in to see the commands the agent can use. On Ask, keep the CLI open
while you approve the call. For a Graphite read, Approvals shows the captured
output. The agent gets that exact text after you approve it.

Graphite's extra commands cover repository and stack work, pull requests, and
local CLI preferences. See the [command coverage inventory](machine-tool-coverage.md)
for Graphite and eSpeak NG. Authenticate
in Graphite itself. Commands that require a person to use an editor or terminal
wizard, such as reorder and split by hunk, are still run directly in Graphite.
Publishing or queuing a stack takes a tracked branch name. On Ask, Approvals
shows the relevant branches and commits for publishing, queueing, downstack
submissions, and updates to pull requests. The CLI checks them again after
approval and uses the same remote target trunk it showed you. File changes
include a hash of the working-copy contents and index. Editing an approved
path while the request waits requires a new approval. `graphite show-log
--format default` includes worktree paths when Graphite has them. The long log
requires `--scope all-branches`. Use `graphite restack-branches --scope only`,
`--scope upstack`, or `--scope downstack` to limit a restack.
Use `graphite create-branch-on` to name the base, `graphite sync-all-trunks` to
sync every configured trunk, and `graphite submit-to-trunk` to name the remote
base for a downstack submission.

The speech commands use macOS `say` or Linux `espeak-ng`. Native audio output
and playback work on both. Audio device and format listing and AUNetSend use
macOS. Phoneme transcription, SSML controls, and voice data compilation use
eSpeak NG. MBROLA phoneme output also needs the MBROLA backend and an installed
MBROLA voice.
On Linux, `tts render-with-espeak --punctuation-characters '?!'` speaks just
those marks. `--split-minutes` returns a ZIP of numbered WAVs, split at sentence
boundaries. `tts transcribe-phonemes --tie default` joins multi-letter phonemes
with eSpeak NG's default tie character.
`tts render-with-local-voice` uses a voice file from the working directory, and
`tts compile-phonemes-from-directory` builds from a named source directory.
Pitch range, deterministic synthesis, and custom SSML break timing require an
eSpeak NG build that advertises those options.
On macOS, use `tts list-audio-formats --format m4a --list bit-rates` to look up
bit rates before setting the encoding, bit rate or quality with
`tts render-audio`.

## Agents

An agent that runs somewhere else, such as Muse, Claude or ChatGPT, signs in by itself and asks you to approve it. That only says who it is. It then waits at https://tools.uptonm.dev/agents, and can't use anything until you let it in there: select **Choose settings**, pick a preset, change what you like, and select **Allow**. It works from its next call.

When you let an agent in or edit a preset, choose defaults for **Reads** and **Writes**. Reads only look things up. Writes cover everything else. Gmail, Calendar and Drive have separate settings.

| Setting   | What happens                                                       |
| --------- | ------------------------------------------------------------------ |
| **Off**   | The agent cannot use the tool.                                     |
| **Ask**   | Each use waits in [Approvals](https://tools.uptonm.dev/approvals). |
| **Allow** | The agent may use the tool without asking each time.               |

After sign-in, open a service in **Agents** or an agent in **Connectors**. Use search to find a tool or expand the service and its categories. The bars count effective settings, including individual overrides. Select a setting on one tool to save immediately. **Reset** returns it to its inherited setting. Some tools only offer Off and Ask.

Under **Agent Tools → Agents**, these three tools start Off. Enable each separately for an active agent. The profile and access request tools also require a named sign-in.

- **Check its access to every tool** (`self_list_tools`) lists even the tools the agent cannot call, grouped by service. `service` filters by service ID and `tool` by exact name. Pass `nextCursor` back as `cursor` until it is absent. The default is 100 tools and `limit` accepts 1 to 200. The result distinguishes Off, Ask and Allow from missing connections, missing declared API rights and CLI-only tools. It uses saved settings, so it cannot confirm live grants or service health. It never calls a listed tool or changes access.
- **Request ongoing access to one tool** (`self_request_tool_access`) works only on Ask. Pass the exact `tool` name from `self_list_tools`, `access` of `ask` or `allow`, a `reason` of 1–1,000 characters and `confirm: true`. Only the owner can choose **Grant access** or **Deny** in [Approvals → Access requests](https://tools.uptonm.dev/approvals?view=requests&type=access). Ask requires approval for each use. Allow permits use within the existing policy and service limits. A grant lasts until changed or revoked in Agents and affects only this agent and tool. It never runs the tool. Poll `get_approval_result` with the returned request ID. Repeating a pending request reuses it. A changed permission can invalidate the request.
- **Edit its own display name or picture** (`self_update_profile`) accepts a `name` of 1 to 40 characters, one picture, or both, with `confirm` set to true. Supply a direct public HTTPS `pictureUrl` reachable over IPv4 without redirects or a raw base64 `file`. JPEG, PNG and WebP pictures must fit within 256 KiB and 4,194,304 pixels. Agent Tools stores a 128-pixel square WebP. A named agent can edit only its own display profile. Agent Tools shows the updated name and picture on later reads, including for older activity and approvals. Its original sign-in name, address, permissions and history remain intact.

Where a tool call offers **Always allow**, this approves the call and sets that tool to Allow for that agent.

**If Reads aren't all on Allow, a write only says whether it worked.** The agent doesn't hear what's there now, why something was refused, or the ID of what it made. You see all of it, on the request and in Activity.

On an agent's page you can change a setting at any time, or disconnect it. All of that counts from its next call, and what it asked for and may no longer do is cancelled. New connectors start Off for existing agents. New tools follow the appropriate column unless they explicitly start Off. API tools have [separate defaults](specs/all-api-tools.md#off-until-you-turn-one-on).

**Presets** are settings to start an agent with. Where this page says how a new agent starts, that's the preset Standard. Four come with Agent Tools: Standard, Look only, Assistant and Builder. You can change, add and delete them on the Agents page. An agent gets a copy, so changing a preset changes no agent. On an agent's page, **Save as preset** keeps the settings it has now, and **Start over** replaces them with those of a preset.

**Pause agent** in **Sign-in settings and activity** stops its tool access. **Resume agent** brings back access with its saved settings. A change that already started can finish. You can deny a waiting request during the pause, or approve it after resuming if it hasn’t expired. Other agents, your own CLI sign-in, workers and scheduled runs continue. A queue worker using the paused CLI sign-in can still finish and report its run with the queue’s tools. You can approve requests for those calls during the pause.

**Pause all sign-ins** pauses regular agent calls while queue workers continue. **Pause agents and queue** holds both. Resuming a shared pause keeps individual pauses in effect. See [the pause controls](specs/agent-identities.md#pause-an-agent).

A [machine sign-in](#machines) that counts as you can send, merge and delete without approval. Agent-only tools and generated API tools require [an agent sign-in](#an-agent-on-a-machine).

### Let agents sign in

Once, in [Clerk's dashboard](https://dashboard.clerk.com). At the top, pick the instance that the hosted app uses: **Development** if its publishable key starts with `pk_test_`.

1. Open **Agents**, [**MCP servers**](https://dashboard.clerk.com/~/agents/mcp-servers), and select **Add MCP server**. Enter `https://tools.uptonm.dev/api/mcp`, select **Allow public clients to connect**, then **Add server**. Clerk now writes into each sign-in which server it's for, and lets in agents that describe themselves in a document, as Claude does.
2. Open [**OAuth applications**](https://dashboard.clerk.com/~/oauth-applications), then the **Settings** tab. Under **Client onboarding**, turn on **Publish DCR support**. Muse needs it: it registers itself.
3. On the same tab, check that **Include Audience** is on, and set **Refresh token grace period** to 30 seconds. Without the second one, an agent that loses one answer has to sign in again. Save.

This lets anyone register an agent, under any name. It doesn't let any of them in: only your own account can approve one, and Clerk always asks.

### Connect one

Give the agent this address: `https://tools.uptonm.dev/api/mcp`. It opens Clerk's page, where you sign in. **Check where it sends you back to before you select Allow.** The name is whatever the agent chose. For Muse, the address is `agent.meta.ai`.

- **Muse:** send it this message: "Create a custom connector for a remote MCP server. Name: Agent Tools. Transport: remote streamable HTTP. URL: https://tools.uptonm.dev/api/mcp. Auth: OAuth. There is no API key."
- **Claude:** on the [Agents page](https://tools.uptonm.dev/agents), select **Add to Claude**. Claude opens with the name and the address filled in. Check that the address is the one above, select **Continue**, keep what Claude found, then **Add**.
- **ChatGPT:** at https://chatgpt.com/plugins, select the plus button, then **Add custom MCP server**. Enter a name and the address, choose **OAuth**, then **Create as a plugin**.

Then open https://tools.uptonm.dev/agents. Look for **Waiting for your decision**, with the address you just checked. Select **Choose settings**, and then **Allow**. If there's one you didn't connect yourself, select **Decline**. It can start right away, with a search for its tools. To have them in its list, it may need a new chat.

In **Agents**, open the agent, then **Sign-in settings and activity → Tool discovery**. **Automatic** switches to search above 50 tools. Choose **Every tool** or **A search** to override that choice. These settings change how the agent finds its available tools and leave its permissions alone.

If an agent can't connect although you approved it, filter the Agents list by **Status → Sign-in failed** and open the sign-in to see why.

A disconnected agent stays out, even if you approve it on Clerk's page again. **Let it back in** on its page is the only way back, and it then starts over with a preset. One that signed in from a machine has no such button: its sign-in is gone, and it asks again with `agent-tools agent add`.

## Notifications

The site can tell your phone or computer when something waits for you. Open https://tools.uptonm.dev/notifications on each one and turn it on there. An iPhone or iPad needs the site on its Home Screen first, and the page says how.

To check delivery with the app closed, open **Notifications → Devices & sound** in the installed app. Turn on this device and allow notifications. Choose **Test this device in 10 seconds**, then close the app. Tap the test to open Notifications. The log shows whether the push service accepted it. Only seeing it on the phone confirms delivery.

Turn a device off to stop future sends. Choose **Forget** while it is off to remove the stored subscription. To check that it stays off, send a test from another enabled device. To enable a forgotten device again, open Agent Tools on it.

Two settings of the Vercel project make this work. Both are set already, for all environments:

- `WEB_PUSH_PUBLIC_KEY` is what a device gets when you turn notifications on. From then on, it only takes the ones that belong to this key. It isn't secret.
- `WEB_PUSH_PRIVATE_KEY` is the other half, and signs each notification. It's secret: whoever has it and knows a device's address could send one in the site's name. Vercel doesn't show it again, and there's no copy.

Leave them as they are, unless the private one got out. **If you replace them, every device has to turn notifications off and on again,** and gets none until then. Always replace both together. With only one, or two that don't belong together, the deploy stops.

Generate a pair locally and save both values directly in the hosted app's
environment settings.

```sh
node -e 'const key = require("node:crypto").createECDH("prime256v1"); key.generateKeys(); console.log("WEB_PUSH_PUBLIC_KEY=" + key.getPublicKey("base64url")); console.log("WEB_PUSH_PRIVATE_KEY=" + key.getPrivateKey("base64url"))'
```

## Check and clean up

1. Run `agent-tools status`. Every connector you set up should say that it works. The command ends with an error while any connector isn't set up, which is fine if you left some out.
2. Delete the file with `home`'s secrets: `rm ~/home-secrets.json`.

## Home Connection by hand

For a Linux machine that `agent-tools home-connection install` can't handle, such as one without `apt`, `sudo` or systemd. This makes the same things with the same names, so the command recognizes them later. The commands are for x64. On a Raspberry Pi or another ARM machine, use `arm64` in the file name.

### Install agent-tools and sign it in

```sh
gh release download --repo uptonm/agent-tools --pattern agent-tools-linux-x64 --output agent-tools --clobber
sudo install -m 755 agent-tools /usr/local/bin/agent-tools
```

Give it a user of its own, and sign that user in. Open the link it prints, on any device, check the code and press **Connect**. With `--for home-connection`, the page doesn't ask what the sign-in counts as: it's only for Home Connection from the start.

```sh
sudo useradd --system --create-home --home-dir /var/lib/agent-tools agent-tools
cd / && sudo -u agent-tools -H agent-tools login --app https://tools.uptonm.dev --for home-connection
```

### Run `serve` as a service

Save this as `/etc/systemd/system/agent-tools-serve.service`. Without systemd, run `agent-tools serve` as the user `agent-tools` with whatever your system has for that.

```ini
[Unit]
Description=agent-tools serve
Wants=network-online.target
After=network-online.target

[Service]
User=agent-tools
Environment=HOME=/var/lib/agent-tools
ExecStart=/usr/local/bin/agent-tools serve
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

Don't give this service a writable path under `/var/lib/agent-tools`: `agent-tools upgrade` runs as root and trusts the login there.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now agent-tools-serve
journalctl -u agent-tools-serve -n 5
```

It should say `Listening on http://127.0.0.1:8765.` and `Home Connection doesn't run on this machine yet.` Only programs on the same machine can reach that port. The port has to stay 8765 for the setup on the page.

Requests older than a minute, or from more than 2 seconds in the future, are refused, so the clock has to be right: `timedatectl` should say `System clock synchronized: yes`.

### Install cloudflared

It opens the tunnel. These are [Cloudflare's commands](https://pkg.cloudflare.com/) for Debian and Ubuntu, and that page has the ones for other systems. From then on it's updated with the rest of the system.

```sh
sudo mkdir -p --mode=0755 /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt-get update && sudo apt-get install cloudflared
```

That's all: `serve` starts it, with the right token. Go on at the page, as under [Set it up](#set-it-up). If the page keeps waiting for the machine, restart the service with `sudo systemctl restart agent-tools-serve`: it looks for its tunnel for half an hour after it starts.

### Update it by hand

```sh
cd / && sudo env HOME=/var/lib/agent-tools agent-tools upgrade
```

Root replaces the file, with the login that `serve` uses. `serve` then finishes its running calls and starts again with the new file. A machine with v21 or older can't do this yet: repeat the first two commands under [Install agent-tools](#install-agent-tools-and-sign-it-in) once, then run `sudo systemctl restart agent-tools-serve`.

### Make the tunnel by hand

Instead of the setup on the page, for when it doesn't work, or when you want other names or another port. Do these in this order. The lock comes before the address works, so the address is never open.

**Make the service token**

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Zero Trust**, **Access controls**, **Service credentials**, **Service Tokens**, and select **Create Service Token**.
2. Name it `agent-tools`, pick a duration, and select **Generate token**.
3. Copy the client ID and the client secret into your password manager. Cloudflare shows the secret once. Note the day it expires.

**Lock the address**

Pick an address, such as `home-connection.<your domain>`.

1. In **Zero Trust**, under **Access controls**, open **Applications** and add a self-hosted application for that address.
2. Give it one policy, with the action **Service Auth** and an **Include** rule of **Service Token**, `agent-tools`. With the action **Allow**, Cloudflare would ask for a login instead and every call would fail.
3. Leave **401 Response for Service Auth policies** off. The Home Connection page only sends the token to an address where it recognizes Cloudflare Access.

**Make the tunnel**

1. In the dashboard, open **Networking**, **Tunnels**, and select **Create a tunnel**. Name it `home-connection`.
2. Pick your operating system and run the commands it shows on the machine. They run `cloudflared` as a service that starts with the machine.
3. Once it's connected, open the tunnel's **Routes** tab and select **Add route**, **Published application**. Enter the same address, and `http://127.0.0.1:8765` as the service URL. If `serve` runs with another `--port`, use that.

`systemctl status cloudflared` on the machine should say `active`, and the dashboard should call the tunnel `Healthy`. Don't set cloudflared's log level to `debug`: it would log the service token.

**Connect the two**

1. Open https://tools.uptonm.dev/home-connection and then **Set it up by hand**. Choose the machine under **Machine**, and enter the address, the client ID and the client secret.
2. Select **Check and save**. It tries the whole way first. If a part doesn't work, or the address isn't locked, it says so and saves nothing.
3. The page should then say **Online**.

## The sign-in that Agent Tools shares

Since December 24, 2026, Agent Tools shares the Clerk app of the other sites, and signing in happens at https://auth.uptonm.dev.

- **Sign out** in Agent Tools signs you out of the other sites too.
- If you're already signed in at another of your sites, a page may say **You came here with a sign-in from another site.** That's right: select **Sign in here**.
- The sign-in and the Google connector are in the same Google Cloud project. So if you ever [disconnect Google](#google) in Agent Tools, the next sign-in with Google asks for your approval once more.
- **Machines don't use it.** Each has a token of Agent Tools' own, and so has each [agent on a machine](#an-agent-on-a-machine). If one ever says `This machine is signed out. Run: agent-tools login`, do just that.
- An agent from before the move has to be let in again: remove Agent Tools in Muse, Claude or ChatGPT, then [connect it](#connect-one). It's a new one under **Waiting for you**, where you choose its settings again. If its old entry is still there, open that and select **Disconnect**.

**Left to clean up,** once it has run well for a while:

1. In the [Vercel project](https://vercel.com/mike-uptons-projects/agent-tools/settings/environment-variables), delete `CLERK_DEVELOPMENT_SECRET_KEY` and `CLERK_CLI_CLIENT_ID`. Vercel doesn't let an agent delete a setting.
2. Then an agent can delete what the code only has for the old way: `apps/mcp/auth/secret-key.ts`, its imports, `giveClerkItsKey` in `server/settings.ts`, and `CLERK_CLI_CLIENT_ID` in `settings.ts` and `auth/clerk.ts`.
