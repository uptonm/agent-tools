# Connect a service with a button

For whoever adds a connector, next to [the guide for agents](../AGENTS.md#add-a-connector).

Three kinds of values are involved, and each has one place:

| What                                                       | Who sets it                                        | Declared in             | Saved in           |
| ---------------------------------------------------------- | -------------------------------------------------- | ----------------------- | ------------------ |
| The server's app: what identifies agent-tools to a service | The owner, once, as settings of the Vercel project | `connection.app.fields` | The environment    |
| A connection: what one user approved                       | The Connect button. Nobody types it                | `connection`            | `connections`      |
| Settings, such as a default repo                           | Each user, on Connectors                           | `fields`                | `connector_fields` |

Export a `connection` and put it on the `Connector`. Its types, in `packages/internal/connection.ts`, say what each part is for. When the service's own page says something that needs explaining, as Google's does, say it in `pageNote`. The hosted app does the rest for every service alike, in `apps/mcp/connect`: the page, the state, the callback at `/connectors/<service>/callback`, encryption, refreshing, and Disconnect. Nothing under `apps/mcp` should name your service.

**`kind: "installed"`** is for an app that's installed on an account: GitHub, Discord, Vercel. Copy `packages/github/connection.ts`. `find` has to prove where the app is installed by asking the service, with the app's own credential or with the one-time code. An ID from the address can be made up. When the service names itself in `issuer`, check it. If anyone could have installed the app, refuse. When the server's own credential reaches more than one user's data, as a bot does, check every ID that a tool takes against the connection, as `packages/discord/operations/check-channel.ts` does.

**`kind: "oauth"`** is for signing in: Linear, Google, Spotify, Home Assistant. `tests/fake-oauth.ts` has two small ones.

- You write four steps: the page to open, `exchange`, `refresh` and `revoke`. The hosted app calls `refresh` before an access token runs out, one call at a time for each user, and saves the new pair. Never refresh in your client.
- **Ask for everything the tools need at once**, to read and to change. The user approves it one time, and each agent's settings say what it does with it. Leave out what no tool should ever do, and say so in `docs/setup.md`.
- **A connection from before has fewer permissions.** What it could do goes on working. A tool that needs more fails with `unauthorized`, and says to connect again on the Connectors page.
- Your tools get `accessToken`, and nothing else of the sign-in.
- Throw `unauthorized` when the service refuses a refresh token, with a message that says to connect again.
- Leave out `app` when the service has no app to register. A setting the sign-in needs, such as an address, is a required field.
- Mark a setting that says where tokens go, such as the address of the user's own server, with `isAddress`. A sign-in keeps the ones it was made with. If the user changes one, nothing is sent until they connect again.
- For a service on the home network, the hosted app sends `exchange`, `refresh` and `revoke` to the machine at home, and `packages/assistant` is the one to copy: those three are in `sign-in.ts`, which runs there, and the rest is in `connection.ts`. Use `signInDeadline` for all the requests of a step together. Never put a refresh token anywhere but in a step: tools on that machine don't get it either.
- Before a token goes to an address that somebody typed in, call `makeSure`: see [Add a local connector](../AGENTS.md#add-a-local-connector).

**`kind: "password"`** is for a service at home that only knows passwords, and has no page to approve access on: Beszel, Uptime Kuma. Copy `packages/beszel`: what runs at home is in `sign-in.ts`, and the rest is in `connection.ts`.

- `asks` names what the user types in. It goes to the service once, through the machine at home, and is never saved, shown or logged. `logIn` returns the token that the service gives for it, and the app keeps that one as it keeps an OAuth sign-in's, tied to the address. Your tools get it as `accessToken`.
- If the service sends the user a code first, return `goesOn` with what the second request needs, and declare `code`. A code that an app shows is one more of the `asks`.
- Say in `ends` when the token stops working. If it runs out by itself, give it an `expiresIn` and a `refresh`: a daily job renews it for whoever doesn't use it.
- Some services answer an ended token with nothing instead of an error. Find that out before a tool says that there's nothing.
- If agents can see something without a sign-in, such as a public page, name it and the settings it takes in `without`.
- Throw `unauthorized` when the token has ended. The page then asks to sign in again.

For the first two kinds:

1. **Name the app's fields** in `app.fields`. Each is a setting named after the service and the field: `clientId` of `linear` is `LINEAR_CLIENT_ID`. Nothing else has to know that name. The site never asks for these values or mentions them. While a service has none, it isn't on Connectors, and its tools aren't offered: `apps/mcp/calls/offered.ts` decides that for the page, the CLI and MCP alike. If a user can also connect it with a key of their own, declare those fields as `byHand` on the connection, as `packages/vercel/connection.ts` does. Then the page asks for them while the app isn't set.
2. **Name what the tools need** of them in `app.forTools`. Only those reach your tools, through `readFields`. Leave out a client secret that only signing in uses.
3. **Check the app** in `app.check`, with a call that fails for a wrong ID or key and changes nothing. Throw `AppRefused` only for the service's own words, such as `invalid_client`: that stops the deploy. Any other error doesn't. A bare 403 may come from a firewall and says nothing about the values. If the service has no such call, check the form of what you can and say so in `docs/setup.md`.
4. **Write the steps** for making the app in `docs/setup.md`, under "Register the server's apps": a link, what to enter, what comes out, and which setting it goes in. Add the settings to the block there. Link to a form that's already filled in where the service has one. Mark each step as secret or not, because the owner may hand the others to an agent.
5. **Test the whole way:** Connect, a forged way back, every tool, Disconnect. Give the service's entry in `tests/connector-cases.ts` a `connect`, and that runs for it. `tests/service-apps.test.ts` covers a missing and a wrong app for every service. Test the service's own refusals next to its tools, as `tests/discord.test.ts` does.

A connector that asks for keys today has values saved. A key can't become an OAuth sign-in, so name the old field in `connection.oldFields`. Tools get it until the user has pressed Connect. Take it out once the new connection is proven live.
