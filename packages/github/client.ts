import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type AppCredential, createAppJwt } from "./app-jwt";
import { queryError, readJson, refusedError } from "./responses";

const API = "https://api.github.com";
const JSON_TYPE = "application/vnd.github+json";
// For all requests of one tool call together, so the CLI's 30 seconds are never reached.
const TIMEOUT_MS = 20_000;

interface Request<Schema extends z.ZodType> {
  /** Starts with a slash. Encode anything that came from the caller. */
  path: string;
  /** What is being asked for, such as "run 12 in a/b", for error messages. */
  what: string;
  response: Schema;
  accept?: string;
}

const appSchema = z.object({
  slug: z.string(),
  owner: z.object({ id: z.int() }),
});

const installationsSchema = z.array(
  z.object({
    id: z.int(),
    account: z.object({ id: z.int() }).nullable(),
    html_url: z.url(),
    suspended_at: z.string().nullable(),
    permissions: z.record(z.string(), z.string()).default({}),
  }),
);

const tokenSchema = z.object({
  token: z.string(),
  permissions: z.record(z.string(), z.string()).default({}),
});

const graphqlSchema = z.object({
  data: z.unknown(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
});

const conversionSchema = z.object({
  id: z.int(),
  slug: z.string(),
  pem: z.string(),
});

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API}${path}`, {
      ...init,
      headers: {
        accept: JSON_TYPE,
        "user-agent": "agent-tools",
        "x-github-api-version": "2022-11-28",
        ...init.headers,
      },
    });
  } catch (cause) {
    throw new ToolError("upstream", "GitHub did not answer.", { cause });
  }
}

/** The only file that talks to GitHub. Make one client for each tool call. */
export function createGithubClient(credential: AppCredential) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);

  async function asApp<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
    method = "GET",
  ): Promise<z.output<Schema>> {
    const authorization = `Bearer ${createAppJwt(credential)}`;
    const response = await send(path, {
      method,
      headers: { authorization },
      signal,
    });
    if (response.status === 401 || response.status === 404) {
      throw new ToolError(
        "unauthorized",
        "GitHub rejected the App's ID or private key.",
      );
    }
    if (!response.ok) throw refusedError(response, "App", {});
    return readJson(response, schema);
  }

  /** The App on its owner's account. If the App is public, other accounts don't count. */
  async function findInstallation() {
    const [app, installations] = await Promise.all([
      asApp("/app", appSchema),
      asApp("/app/installations?per_page=100", installationsSchema),
    ]);
    const installation = installations.find(
      ({ account }) => account?.id === app.owner.id,
    );
    return { slug: app.slug, installation };
  }

  async function createToken() {
    const { installation } = await findInstallation();
    if (!installation || installation.suspended_at) {
      const state = installation ? "suspended" : "not installed on any repo";
      throw new ToolError(
        "missing_key",
        `The GitHub App is ${state}. Fix that on the Connectors page.`,
      );
    }
    const path = `/app/installations/${installation.id}/access_tokens`;
    return asApp(path, tokenSchema, "POST");
  }

  // Lives for this tool call only. GitHub ends it after an hour.
  let created: ReturnType<typeof createToken> | undefined;
  const installationToken = () => {
    created ??= createToken();
    return created;
  };

  async function asInstallation(
    path: string,
    what: string,
    init: RequestInit,
  ): Promise<Response> {
    const { token, permissions } = await installationToken();
    const headers = { ...init.headers, authorization: `Bearer ${token}` };
    const ask = () => send(path, { ...init, headers, signal });
    let response = await ask();
    // These are all reads, so when GitHub is down it's safe to try again.
    if (response.status >= 500) response = await ask();
    if (!response.ok) throw refusedError(response, what, permissions);
    return response;
  }

  return {
    findInstallation,

    async get<Schema extends z.ZodType>(
      request: Request<Schema>,
    ): Promise<z.output<Schema>> {
      const { path, what, accept = JSON_TYPE } = request;
      const response = await asInstallation(path, what, {
        headers: { accept },
      });
      return readJson(response, request.response);
    },

    /** The body as it is, for diffs. */
    async getBody(path: string, what: string, accept: string) {
      const response = await asInstallation(path, what, {
        headers: { accept },
      });
      return response.body;
    },

    async query<Schema extends z.ZodType>(
      document: string,
      variables: object,
      what: string,
      schema: Schema,
    ): Promise<z.output<Schema>> {
      const response = await asInstallation("/graphql", what, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: document, variables }),
      });
      const { data, errors } = await readJson(response, graphqlSchema);
      const [error] = errors ?? [];
      if (error) {
        const { permissions } = await installationToken();
        throw queryError(error.type, what, permissions);
      }
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        throw new ToolError("upstream", "GitHub sent an unexpected response.", {
          cause: parsed.error,
        });
      }
      return parsed.data;
    },
  };
}

export type GithubClient = ReturnType<typeof createGithubClient>;

/** Swaps the one-time code from GitHub's manifest flow for the new App. Needs no sign-in. */
export async function convertManifestCode(code: string) {
  const path = `/app-manifests/${encodeURIComponent(code)}/conversions`;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const response = await send(path, { method: "POST", signal });
  if (!response.ok) throw refusedError(response, "new App for that code", {});
  return readJson(response, conversionSchema);
}
