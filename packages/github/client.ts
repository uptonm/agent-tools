import { AppRefused, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type AppCredential, createAppJwt } from "./app-jwt";
import { atMost } from "./at-most";
import { describeNeeded, isGranted, TO_LOOK, toLookWith } from "./permissions";
import { nameOf, pathOf, type Repo } from "./refs";
import {
  CHECK_FIRST,
  queryError,
  readJson,
  refusedChange,
  refusedError,
} from "./responses";

const API = "https://api.github.com";
const JSON_TYPE = "application/vnd.github+json";
// For all requests of one tool call together, so the CLI's 30 seconds are never reached.
const TIMEOUT_MS = 20_000;
/** For all requests of one call. GitHub takes up to 100 at once from all of us. */
const AT_ONCE = 20;

/** Where GitHub keeps the logs of builds. */
const LOG_STORAGE =
  /\.(blob\.core\.windows\.net|actions\.githubusercontent\.com)$/;

/** Less than the App may do, for a token that only has one job. */
export interface TokenLimits {
  /** Left out, it's every repo that the App can see. */
  repositories?: string[];
  /** The same by GitHub's IDs, which stay when a repo gets another name. */
  repository_ids?: number[];
  permissions: Record<string, string>;
}

interface Request<Schema extends z.ZodType> {
  /** Starts with a slash. Encode anything that came from the caller. */
  path: string;
  /** What is being asked for, such as "run 12 in a/b", for error messages. */
  what: string;
  response: Schema;
  accept?: string;
}

interface Change<Schema extends z.ZodType> {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  /** What is being changed, such as "issue a/b#1", for error messages. */
  what: string;
  body?: object;
  /** Left out when the answer says nothing. */
  response?: Schema;
}

const appSchema = z.object({
  slug: z.string(),
  owner: z.object({ id: z.int() }),
});

const installationSchema = z.object({
  id: z.int(),
  app_slug: z.string(),
  account: z.object({ id: z.int(), login: z.string() }).nullable(),
  suspended_at: z.string().nullable(),
  permissions: z.record(z.string(), z.string()).default({}),
});

const tokenSchema = z.object({
  token: z.string(),
  permissions: z.record(z.string(), z.string()).default({}),
});

const graphqlSchema = z.object({
  data: z.unknown(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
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

const gone = () =>
  new ToolError(
    "missing_key",
    "The GitHub App isn't installed there any more. Connect GitHub again on the Connectors page.",
  );

/** Talks to GitHub as the App itself, which can only see where it's installed. */
export function createAppClient(
  credential: AppCredential,
  signal = AbortSignal.timeout(TIMEOUT_MS),
) {
  const ask = (path: string, method = "GET", body?: unknown) =>
    send(path, {
      method,
      headers: { authorization: `Bearer ${createAppJwt(credential)}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });

  async function read<Schema extends z.ZodType>(
    response: Response,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    if (response.status === 401) {
      throw new AppRefused("GitHub rejected the App's ID or private key.");
    }
    if (!response.ok) throw refusedError(response, "App", {});
    return readJson(response, schema);
  }

  /** Fails when the App can't be used there, and says why. */
  async function readInstallation(response: Response) {
    const installation = await read(response, installationSchema);
    if (installation.suspended_at) {
      throw new ToolError(
        "missing_key",
        "The GitHub App is suspended. Unsuspend it at https://github.com/settings/installations.",
      );
    }
    return installation;
  }

  async function getInstallation(id: string) {
    const response = await ask(`/app/installations/${pathPart(id)}`);
    if (response.status === 404) throw gone();
    return readInstallation(response);
  }

  /** Undefined when the App doesn't have one of the permissions itself. */
  async function askToken(id: string, limits?: TokenLimits) {
    const path = `/app/installations/${pathPart(id)}/access_tokens`;
    const response = await ask(path, "POST", limits);
    if (response.status === 404) throw gone();
    // What GitHub answers for a suspended one.
    if (response.status === 403) await getInstallation(id);
    if (response.status === 422 && limits) return undefined;
    return read(response, tokenSchema);
  }

  async function createToken(id: string, limits?: TokenLimits) {
    const created = await askToken(id, limits);
    if (created) return created;
    const { permissions } = await getInstallation(id);
    const needed = Object.entries(limits?.permissions ?? {})
      .map((pair) => pair.join("="))
      .filter((each) => !isGranted(each, permissions))
      .join(", ");
    if (!needed) {
      throw new ToolError(
        "unauthorized",
        "GitHub gave the App no key for this repo. It may not see it any more. Its repos are at https://github.com/settings/installations.",
      );
    }
    throw new ToolError(
      "unauthorized",
      `The GitHub App is missing a permission: ${describeNeeded(needed)}. Add it in the App's settings on GitHub, then accept it on the installation.`,
    );
  }

  return {
    getApp: async () => read(await ask("/app"), appSchema),
    listInstallations: async () =>
      read(
        await ask("/app/installations?per_page=100"),
        z.array(installationSchema),
      ),
    getInstallation,

    /** The installation that can read a repo, whoever is asking. */
    async findInstallation(repo: Repo) {
      const response = await ask(`${pathOf(repo)}/installation`);
      if (response.status === 404) {
        throw new ToolError(
          "missing_key",
          `The server's GitHub App can't read ${nameOf(repo)}. The owner adds that repo to the App at https://github.com/settings/installations.`,
        );
      }
      return readInstallation(response);
    },

    /** GitHub doesn't tell the App itself. It shows a public one to anybody, and hides a private one. */
    async isPublic(slug: string): Promise<boolean> {
      const response = await send(`/apps/${slug}`, { signal });
      if (response.ok) return true;
      if (response.status === 404) return false;
      // Nobody is signed in here, so this is never about the App. GitHub allows
      // 60 of these an hour for each address, and others share the server's.
      if (response.status === 403 || response.status === 429) {
        throw new ToolError(
          "rate_limited",
          "GitHub is getting too many requests from this server's address, so it didn't say whether the App is private. Nothing is wrong with the App. Try again later.",
        );
      }
      throw refusedError(response, "App", {});
    },

    createToken,

    /** One that can read what the App can, and change nothing. */
    async createTokenToLook(id: string) {
      const created = await askToken(id, { permissions: TO_LOOK });
      if (created) return created;
      // An App with less can still do a part, so it's only asked about when that's so.
      const { permissions } = await getInstallation(id);
      return createToken(id, { permissions: toLookWith(permissions) });
    },

    /**
     * One that sees the drafts of a repo, which GitHub only shows to who may
     * write there. It's for that repo and its files alone. Undefined when the
     * App may only read, or isn't installed there.
     */
    createTokenForDrafts: (id: string, repo: Repo) =>
      askToken(id, {
        repositories: [repo.name],
        permissions: { contents: "write" },
      }),
  };
}

export type AppClient = ReturnType<typeof createAppClient>;

/**
 * Talks to GitHub as the App on one account, with what the user allowed there.
 * Make one for each tool call. With "look", GitHub refuses every change.
 */
export function createGithubClient(
  credential: AppCredential,
  installationId: string,
  limits?: TokenLimits | "look",
) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const app = createAppClient(credential, signal);
  const inTurn = atMost(AT_ONCE);

  // Lives for this tool call only. GitHub ends it after an hour.
  let created: ReturnType<AppClient["createToken"]> | undefined;
  const installationToken = () => {
    created ??=
      limits === "look"
        ? app.createTokenToLook(installationId)
        : app.createToken(installationId, limits);
    return created;
  };

  async function asInstallation(
    path: string,
    what: string,
    init: RequestInit,
    asked = installationToken(),
  ): Promise<Response> {
    const { token, permissions } = await asked;
    const headers = { ...init.headers, authorization: `Bearer ${token}` };
    const ask = () => inTurn(() => send(path, { ...init, headers, signal }));
    let response = await ask();
    // These are all reads, so when GitHub is down it's safe to try again.
    if (response.status >= 500) response = await ask();
    const isAnswer = response.ok || response.status === 302;
    if (!isAnswer) throw refusedError(response, what, permissions);
    return response;
  }

  async function get<Schema extends z.ZodType>(
    request: Request<Schema>,
    asked?: ReturnType<AppClient["createToken"]>,
  ): Promise<z.output<Schema>> {
    const { path, what, accept = JSON_TYPE } = request;
    const init = { headers: { accept } };
    const response = await asInstallation(path, what, init, asked);
    return readJson(response, request.response);
  }

  function ifMissing(error: unknown): undefined {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }

  return {
    getInstallation: () => app.getInstallation(installationId),

    get: <Schema extends z.ZodType>(request: Request<Schema>) => get(request),

    /** The same for the releases of a repo, with its drafts when the App may see them. Its token may write, so it stays in here and makes this one request. */
    async getWithDrafts<Schema extends z.ZodType>(
      repo: Repo,
      request: Request<Schema>,
    ) {
      const token = await app.createTokenForDrafts(installationId, repo);
      const answer = await get(request, token && Promise.resolve(token));
      return { answer, hasDrafts: !!token };
    },

    /** Undefined when it isn't there. Look at the repo first: one that the App can't see looks the same. */
    find: <Schema extends z.ZodType>(request: Request<Schema>) =>
      get(request).catch(ifMissing),

    /** The same for whether something is there. */
    async exists(path: string, what: string): Promise<boolean> {
      const headers = { accept: JSON_TYPE };
      return !!(await asInstallation(path, what, { headers }).catch(ifMissing));
    },

    /** Where GitHub sends us for a file, which it doesn't hand out itself. */
    async getRedirect(path: string, what: string, accept: string) {
      const response = await asInstallation(path, what, {
        headers: { accept },
        redirect: "manual",
      });
      return response.headers.get("location");
    },

    /** The log of a build, which GitHub keeps somewhere else. Its address works without a credential, so never log it. */
    async getLog(path: string, what: string) {
      const response = await asInstallation(path, what, {
        redirect: "manual",
      });
      const url = URL.parse(response.headers.get("location") ?? "");
      if (url?.protocol !== "https:" || !LOG_STORAGE.test(url.hostname)) {
        throw new ToolError(
          "upstream",
          `GitHub didn't say where the ${what} is, or it's somewhere new.`,
        );
      }
      // Without the App's token: this isn't GitHub's own server.
      const log = await fetch(url, { redirect: "error", signal }).catch(
        () => undefined,
      );
      if (!log?.ok) {
        throw new ToolError("upstream", `GitHub didn't send the ${what}.`);
      }
      return log.body;
    },

    /** The body as it is, for diffs. */
    async getBody(path: string, what: string, accept: string) {
      const response = await asInstallation(path, what, {
        headers: { accept },
      });
      return response.body;
    },

    /** Sent once. Without an answer, nobody knows whether it went through. */
    async change<Schema extends z.ZodType = z.ZodUnknown>({
      method,
      path,
      what,
      body,
      response: schema,
    }: Change<Schema>): Promise<z.output<Schema>> {
      const { token, permissions } = await installationToken();
      const unknown = (cause: unknown) =>
        new ToolError("upstream", `GitHub did not answer.${CHECK_FIRST}`, {
          cause,
        });
      const response = await send(path, {
        method,
        headers: { authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      }).catch((cause) => {
        throw unknown(cause);
      });
      if (!response.ok) throw await refusedChange(response, what, permissions);
      // biome-ignore lint/suspicious/noExplicitAny: nobody reads an answer without a schema.
      if (!schema) return undefined as any;
      return readJson(response, schema).catch((cause) => {
        throw unknown(cause);
      });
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
