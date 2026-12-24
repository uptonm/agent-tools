# agent-tools

One list of tools, usable from a CLI and from an MCP server. A hosted app, https://tools.uptonm.dev, makes every call and holds every connector key. Machines hold only a token of their own, which the owner can revoke.

```
apps/cli           commands for the hosted app's tools, compiled to one binary with Bun
apps/mcp           the hosted app, on Next.js
  app/             pages, and the API the CLI and MCP clients call
  auth/            clerk.ts (the only file that talks to Clerk), machine tokens
  db/              the only code that talks to Neon: schema, migrations, keys, machines, activity
  call-tool.ts     the one way to run a tool, so every call is logged
  settings.ts      the only file that reads the environment
packages/internal  defineTool, KeyStore, the CLI's contract with the hosted app, HTTP, errors
packages/catalog   the one list of tools
packages/linear    client.ts (the only file that talks to Linear), operations/, tools/
lint               the Biome rule that keeps connectors from reading keys themselves
tests              end-to-end tests, and the local stack they run on
```

## Run it without any accounts

```sh
bun install
bun run check    # types, lint, tests
bun run local    # builds the CLI, starts the hosted app, prints how to sign in
```

Both use the production build and a real Postgres. Clerk's and Linear's servers are fakes. They need `node` and `openssl`.

## Set up the real thing

1. **Clerk.** Create an application, turn on its production instance, and make that invite-only. Create your own user. [Production needs a domain you own](https://clerk.com/docs/guides/development/deployment/vercel). A development instance also works on `*.vercel.app`, which is enough to try it out.
2. **Clerk, for the CLI.** Under OAuth applications, add one called `agent-tools CLI`. Turn on **Public** and **Device authorization grant**, and allow the `profile` scope.
3. **Vercel.** Create a project with `apps/mcp` as its root directory. Turn preview deployments off. Add Neon from the Vercel marketplace, connected to production only. That sets both `DATABASE_URL` settings.
4. **Settings.** Add the rest of these to the Vercel project:

| Setting                             | Value                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | From Clerk's API keys page                                                |
| `CLERK_SECRET_KEY`                  | From Clerk's API keys page                                                |
| `CLERK_CLI_CLIENT_ID`               | Client ID of the OAuth application from step 2                            |
| `OWNER_USER_ID`                     | Your user ID in Clerk, `user_...`                                         |
| `KEY_ENCRYPTION_KEY`                | Output of `openssl rand -base64 32`. Without it, saved keys can't be read |
| `DATABASE_URL`                      | Neon's pooled address                                                     |
| `DATABASE_URL_UNPOOLED`             | Neon's direct address, only used for migrations                           |

5. **Deploys from GitHub.** Trust this repo's `main` branch to deploy, so no token has to be stored:

```sh
vercel oidc-policies create --name agent-tools-main --project agent-tools --command deploy \
  --issuer https://token.actions.githubusercontent.com --claim aud=https://github.com/uptonm \
  --claim repository=uptonm/agent-tools --claim ref=refs/heads/main
```

6. **Deploy.** Merge to `main`, or run `vercel deploy --prod` from the repo's root. Both create the tables. A changed setting only takes effect after a deploy.
7. **Use it.** Open the app, add your Linear key under Connectors, then run:

```sh
bun run build:cli
dist/agent-tools login --app https://tools.uptonm.dev
dist/agent-tools linear list-my-issues --limit 5
```

MCP clients connect to `/api/mcp` with a machine's token as the bearer, until agents have their own sign-in.

## What happens on a merge

[`ci.yml`](.github/workflows/ci.yml) runs `bun run check` and builds the CLI on every pull request. On `main` it goes on, one step after the other:

1. **Deploy**, only if the checks passed. Vercel builds the app, runs new migrations and then goes live. If the build or a migration fails, the old version stays up.
2. **Release**, only if the CLI's bytes differ from the last release. It's numbered `v1`, `v2` and so on, and holds the three binaries and `SHA256SUMS`.

The old version keeps serving while a migration runs, so write migrations that it can live with: add first, remove in a later merge.

To install a release, on Linux x64 for example:

```sh
gh release download --repo uptonm/agent-tools --pattern agent-tools-linux-x64 --output agent-tools
chmod +x agent-tools
```

## Add a tool

Define it with `defineTool` in its connector's `tools/` and add it to the connector's list. The hosted app picks it up from the catalog, and the CLI gets its commands from the hosted app. A tool gets keys only from `context.keys`; reading the environment anywhere but `settings.ts` fails lint.

A tool that returns a file sets `returnsFile: true` and returns `{ file: toolFile(name, mimeType, bytes) }`, next to any other fields. MCP clients get an image or an embedded file. The CLI saves it, or takes `--out <path>` or `--stdout`. An input made with `fileInput()` takes base64, and its CLI flag takes a path. Files can be up to 3 MB, because Vercel caps a call at 4.5 MB.

After changing `apps/mcp/db/schema.ts`, run `bun run --cwd apps/mcp db:generate`. The next deploy applies the new migration.
