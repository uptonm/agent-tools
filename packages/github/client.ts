import {
  AppRefused,
  GITHUB_PAT_SCOPES,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { type AppCredential, createAppJwt } from "./app-jwt";
import { atMost } from "./at-most";
import { takeItems } from "./operations/pages";
import { describeNeeded, isGranted, TO_LOOK, toLookWith } from "./permissions";
import { nameOf, pathOf, type Repo } from "./refs";
import {
  isOff,
  isSome,
  NoneVisible,
  nothingIsOn,
  notToChange,
  type Some,
} from "./repos-on";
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

export type Permissions = Readonly<Record<string, string>>;

/**
 * What a token is for. It always names its repos: GitHub takes a token without
 * any as one for all that the App can see, so there's no way to leave them out.
 */
type TokenLimits = {
  /** Left out, it's all that the App may do. */
  readonly permissions?: Permissions;
} & (
  | {
      /** GitHub's IDs, which stay when a repo gets another name. */
      readonly repository_ids: Some<number>;
      readonly repositories?: never;
    }
  | {
      /** Only for the CLI's releases, whose repo the site knows by name. */
      readonly repositories: Some<string>;
      readonly repository_ids?: never;
    }
);

/** The one token that isn't for a list of repos. It reads what they're called, and nothing in them. */
interface OnlyNames {
  readonly permissions: { readonly metadata: "read" };
  readonly repository_ids?: never;
  readonly repositories?: never;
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
  /** Whose change it is, where the path doesn't say. */
  repo?: Repo;
}

const appSchema = z.object({
  slug: z.string(),
  owner: z.object({ id: z.int() }),
});

const appPermissionsSchema = z.object({
  permissions: z
    .record(z.string(), z.enum(["none", "read", "write", "admin"]))
    .optional(),
});

const installationSchema = z.object({
  id: z.int(),
  app_slug: z.string(),
  account: z
    .object({ id: z.int(), login: z.string(), type: z.string().optional() })
    .nullable(),
  suspended_at: z.string().nullable(),
  permissions: z.record(z.string(), z.string()).default({}),
});

const tokenSchema = z.object({
  token: z.string(),
  permissions: z.record(z.string(), z.string()).default({}),
  /** What it can get to. GitHub's documentation only promises it "if applicable". */
  repositories: z
    .array(z.object({ id: z.int(), full_name: z.string() }))
    .optional(),
});

type Token = z.output<typeof tokenSchema>;

/** One page of all that a token can get to. */
const reachableSchema = z.object({
  repositories: z.array(
    z.object({ id: z.int(), full_name: z.string(), archived: z.boolean() }),
  ),
});

export type ReachableRepo = z.output<
  typeof reachableSchema
>["repositories"][number];

/** For the owner's page. They're read in a row, 100 at a time. */
const MOST_REACHABLE = 2000;

/** To find the repos that GitHub makes no token for. Enough for a few among 500. */
const MOST_TRIES = 60;

const graphqlSchema = z.object({
  data: z.unknown(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
});

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API}${path}`, {
      redirect: "error",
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

  const askForToken = async (id: string, limits: TokenLimits | OnlyNames) =>
    ask(`/app/installations/${pathPart(id)}/access_tokens`, "POST", limits);

  /** Undefined when GitHub makes none like that: the App doesn't have one of the permissions itself, or can't see one of the repos. */
  async function askToken(
    id: string,
    limits: TokenLimits,
  ): Promise<Token | undefined> {
    // The types say so too. GitHub would take it as all of them.
    const named = limits.repository_ids ?? limits.repositories;
    if (!named?.length) throw nothingIsOn();
    const response = await askForToken(id, limits);
    if (response.status === 404) throw gone();
    // What GitHub answers for a suspended one.
    if (response.status === 403) await getInstallation(id);
    if (response.status === 422) return undefined;
    const token = await read(response, tokenSchema);
    const isMore = token.repositories?.some(
      (repo) => limits.repository_ids?.includes(repo.id) === false,
    );
    if (isMore) {
      throw new ToolError(
        "upstream",
        "GitHub gave a key for more repos than were asked for, so it isn't used.",
      );
    }
    return token;
  }

  async function createToken(id: string, limits: TokenLimits): Promise<Token> {
    const created = await askToken(id, limits);
    if (created) return created;
    const { permissions } = await getInstallation(id);
    const needed = Object.entries(limits.permissions ?? {})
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

  /**
   * The repos that GitHub makes a token for. It refuses a whole list because of
   * one that the App can't see any more, and doesn't say which. So this asks
   * for one half and the other, and never for a token without a list.
   */
  async function findVisible(
    id: string,
    asked: Some<number>,
  ): Promise<number[]> {
    let tries = 0;
    const visibleOf = async (ids: Some<number>): Promise<number[]> => {
      if (++tries > MOST_TRIES) {
        throw new ToolError(
          "unauthorized",
          "GitHub gives the App no key for several of the repos that are on. The owner sees which ones on the Connectors page, under GitHub, and switches them off there.",
        );
      }
      const permissions = { metadata: "read" };
      const isMade = await askToken(id, { repository_ids: ids, permissions });
      if (isMade) return [...ids];
      // One alone that's refused is one that the App can't see.
      if (ids.length === 1) return [];
      const half = Math.ceil(ids.length / 2);
      const halves = [ids.slice(0, half), ids.slice(half)].filter((each) =>
        isSome(each),
      );
      return (await Promise.all(halves.map(visibleOf))).flat();
    };
    return visibleOf(asked);
  }

  return {
    getApp: async () => read(await ask("/app"), appSchema),
    async getAppPermissions() {
      return (await read(await ask("/app"), appPermissionsSchema)).permissions;
    },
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

    /** One that can read these repos as far as the App can, and change nothing. Without those that it can't see any more. */
    async createTokenToLook(id: string, repos: Some<number>): Promise<Token> {
      const created = await askToken(id, {
        repository_ids: repos,
        permissions: TO_LOOK,
      });
      if (created) return created;
      // An App with less can still do a part, so it's only asked about when that's so.
      const { permissions: granted } = await getInstallation(id);
      const permissions = toLookWith(granted);
      const isLess =
        Object.keys(permissions).length < Object.keys(TO_LOOK).length;
      const withLess =
        isLess && (await askToken(id, { repository_ids: repos, permissions }));
      if (withLess) return withLess;
      const visible = await findVisible(id, repos);
      if (!isSome(visible)) throw new NoneVisible(repos.length);
      return createToken(id, { repository_ids: visible, permissions });
    },

    /**
     * One that sees the drafts of a repo, which GitHub only shows to who may
     * write there. It's for that repo and its files alone. Undefined when the
     * App may only read.
     */
    createTokenForDrafts: (id: string, repoId: number) =>
      askToken(id, {
        repository_ids: [repoId],
        permissions: { contents: "write" },
      }),

    /**
     * Every repo that the App can see, for the page where the owner switches
     * them on. This is the only token that isn't for a list of repos. It can
     * read their names and nothing in them, and never leaves this function. No
     * tool gets to it.
     */
    async listReachable(id: string): Promise<ReachableRepo[]> {
      const response = await askForToken(id, {
        permissions: { metadata: "read" },
      });
      if (response.status === 404) throw gone();
      if (response.status === 403) await getInstallation(id);
      const { token } = await read(response, tokenSchema);
      const { items, hasMore } = await takeItems(
        MOST_REACHABLE,
        async (page) => {
          const path = `/installation/repositories?${new URLSearchParams(page)}`;
          const headers = { authorization: `Bearer ${token}` };
          const list = await send(path, { headers, signal });
          if (!list.ok) throw refusedError(list, "list of the App's repos", {});
          return (await readJson(list, reachableSchema)).repositories;
        },
      );
      if (hasMore) {
        throw new ToolError(
          "upstream",
          `The App can see more than ${MOST_REACHABLE} repos. Pick fewer in its settings on GitHub.`,
        );
      }
      return items;
    },
  };
}

export type AppClient = ReturnType<typeof createAppClient>;

/** Sends with a token that's there already. */
function createSender(signal: AbortSignal) {
  const inTurn = atMost(AT_ONCE);
  return async (
    { token, permissions }: Token,
    path: string,
    what: string,
    init: RequestInit,
  ): Promise<Response> => {
    const headers = { ...init.headers, authorization: `Bearer ${token}` };
    const ask = () => inTurn(() => send(path, { ...init, headers, signal }));
    let response = await ask();
    // These are all reads, so when GitHub is down it's safe to try again.
    if (response.status >= 500) response = await ask();
    const isAnswer = response.ok || response.status === 302;
    if (!isAnswer) throw refusedError(response, what, permissions);
    return response;
  };
}

/** Where GitHub sends us for a file, which it doesn't hand out itself. */
const toFile = (accept: string): RequestInit => ({
  headers: { accept },
  redirect: "manual",
});

/**
 * Reads the releases of one repo, for the CLI's own downloads. It works as the
 * server's App and for nobody's account, so no list of anybody's repos counts.
 */
export async function createReleaseClient(
  credential: AppCredential,
  repo: Repo,
) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const app = createAppClient(credential, signal);
  const ask = createSender(signal);
  const { id } = await app.findInstallation(repo);
  const token = await app.createToken(String(id), {
    repositories: [repo.name],
    permissions: { contents: "read" },
  });
  return {
    async get<Schema extends z.ZodType>(request: Request<Schema>) {
      const headers = { accept: JSON_TYPE };
      const { path, what, response: schema } = request;
      return readJson(await ask(token, path, what, { headers }), schema);
    },
    async getRedirect(path: string, what: string, accept: string) {
      const response = await ask(token, path, what, toFile(accept));
      return response.headers.get("location");
    },
  };
}

const REPO_PATH = /^\/repos\/([^/?]+)\/([^/?]+)(?=[/?]|$)/;

/** What isn't in one repo. Whoever asks for it leaves out what's off: see `isOn` and `mayShow`. */
const NOT_IN_A_REPO = /^\/(installation\/repositories|search\/code)\?/;

/** Undefined for a path that isn't in one repo. */
function repoIn(path: string): Repo | undefined {
  const [, owner, name] = path.match(REPO_PATH) ?? [];
  if (owner && name) return { owner, name };
  if (NOT_IN_A_REPO.test(path)) return undefined;
  throw new Error("Nothing says whose repo this request is for.");
}

/** What a query is asked with. Each one is about one repo. */
export type Variables = Repo & Readonly<Record<string, unknown>>;

const foundRepoSchema = z.object({
  id: z.int(),
  owner: z.object({ id: z.int() }),
});

export interface ClientOptions {
  /** The IDs of the repos that the owner switched on, as they are now. */
  reposOn: readonly number[];
  /** With "look", GitHub refuses every change. With permissions, a change can only use those. Left out, it's all that the App may do. */
  limits?: "look" | Permissions | undefined;
  /** As the owner wrote it. Only to say so when it's off. */
  defaultRepo?: string | undefined;
}

/**
 * Talks to GitHub as the App on one account, with what the user allowed there,
 * and only about the repos that are on. Make one for each tool call.
 *
 * What reads has one token for all of them. A change has one for its own repo.
 * GitHub shows any public repo to any token, also one of the owner's that's
 * off, so each request is checked here first.
 */
export function createGithubClient(
  credential: AppCredential,
  installationId: string,
  { reposOn, limits, defaultRepo }: ClientOptions,
) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const app = createAppClient(credential, signal);
  const ask = createSender(signal);
  const getInstallation = () => app.getInstallation(installationId);

  // These live for this tool call only. GitHub ends them after an hour.
  let toLook: Promise<Token> | undefined;
  const toChange = new Map<number, Promise<Token>>();

  async function tokenToLook(): Promise<Token> {
    if (!isSome(reposOn)) throw nothingIsOn();
    toLook ??= app.createTokenToLook(installationId, reposOn);
    return toLook;
  }

  async function tokenToChange(repoId: number): Promise<Token> {
    if (limits === "look") return tokenToLook();
    const token =
      toChange.get(repoId) ??
      app.createToken(installationId, {
        repository_ids: [repoId],
        ...(limits && { permissions: limits }),
      });
    toChange.set(repoId, token);
    return token;
  }

  let account: Promise<{ id: number; login: string } | null> | undefined;
  /** Whose installation this is. */
  async function readAccount() {
    account ??= getInstallation().then((found) => found.account);
    return account;
  }

  const isOn = (id: number) => reposOn.includes(id);

  async function lookUp(repo: Repo): Promise<number | undefined> {
    const token = await tokenToLook();
    const name = nameOf(repo).toLowerCase();
    const listed = token.repositories?.find(
      (each) => each.full_name.toLowerCase() === name,
    );
    if (listed) return listed.id;
    // An old name of one that's on, one that's off, or somebody else's.
    const [owner, found] = await Promise.all([
      readAccount(),
      ask(token, pathOf(repo), `repo ${nameOf(repo)}`, {
        headers: { accept: JSON_TYPE },
      })
        .then((response) => readJson(response, foundRepoSchema))
        .catch(ifMissing),
    ]);
    if (found && isOn(found.id)) return found.id;
    const isOwners =
      !owner ||
      found?.owner.id === owner.id ||
      repo.owner.toLowerCase() === owner.login.toLowerCase();
    if (isOwners) {
      throw isOff(repo, defaultRepo?.trim().toLowerCase() === name);
    }
    return undefined;
  }

  const lookedUp = new Map<string, Promise<number | undefined>>();
  /** The ID of a repo that's on. Undefined for somebody else's, which GitHub only shows when it's public. Throws for one of the owner's that's off. */
  async function idOf(repo: Repo): Promise<number | undefined> {
    const name = nameOf(repo).toLowerCase();
    const found = lookedUp.get(name) ?? lookUp(repo);
    lookedUp.set(name, found);
    return found;
  }

  /** Every read goes through here. */
  async function look(
    path: string,
    what: string,
    init: RequestInit,
    repo = repoIn(path),
  ): Promise<Response> {
    if (repo) await idOf(repo);
    return ask(await tokenToLook(), path, what, init);
  }

  async function get<Schema extends z.ZodType>({
    path,
    what,
    accept = JSON_TYPE,
    response,
  }: Request<Schema>): Promise<z.output<Schema>> {
    return readJson(await look(path, what, { headers: { accept } }), response);
  }

  function ifMissing(error: unknown): undefined {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }

  return {
    getInstallation,
    getAppPermissions: app.getAppPermissions,

    /** How many repos the owner switched on. */
    countOn: () => reposOn.length,

    /** Whether the owner switched this repo on, for a list that GitHub makes. */
    isOn,

    /** Whether what GitHub found in a repo may be shown: one of the owner's has to be on. */
    async mayShow(repo: z.output<typeof foundRepoSchema>): Promise<boolean> {
      if (isOn(repo.id)) return true;
      const owner = await readAccount();
      return owner !== null && repo.owner.id !== owner.id;
    },

    /** Throws when it's one of the owner's that's off. */
    async refuseOff(repo: Repo): Promise<void> {
      await idOf(repo);
    },

    get,

    /** The same for the releases of a repo, with its drafts when the App may see them. Its token may write, so it stays in here and makes this one request. */
    async getWithDrafts<Schema extends z.ZodType>(
      repo: Repo,
      request: Request<Schema>,
    ) {
      const id = await idOf(repo);
      const token =
        id === undefined
          ? undefined
          : await app.createTokenForDrafts(installationId, id);
      if (!token) return { answer: await get(request), hasDrafts: false };
      const headers = { accept: JSON_TYPE };
      const { path, what } = request;
      const response = await ask(token, path, what, { headers });
      return {
        answer: await readJson(response, request.response),
        hasDrafts: true,
      };
    },

    /** Undefined when it isn't there. Look at the repo first: one that the App can't see looks the same. */
    find: <Schema extends z.ZodType>(request: Request<Schema>) =>
      get(request).catch(ifMissing),

    /** The same for whether something is there. */
    async exists(path: string, what: string): Promise<boolean> {
      const headers = { accept: JSON_TYPE };
      return !!(await look(path, what, { headers }).catch(ifMissing));
    },

    /** The log of a build, which GitHub keeps somewhere else. Its address works without a credential, so never log it. */
    async getLog(path: string, what: string) {
      const response = await look(path, what, { redirect: "manual" });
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
      const response = await look(path, what, { headers: { accept } });
      return response.body;
    },

    /** Sent once. Without an answer, nobody knows whether it went through. */
    async change<Schema extends z.ZodType = z.ZodUnknown>({
      method,
      path,
      what,
      body,
      response: schema,
      repo = repoIn(path),
    }: Change<Schema>): Promise<z.output<Schema>> {
      const id = repo && (await idOf(repo));
      if (!id) throw notToChange(what);
      const { token, permissions } = await tokenToChange(id);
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

    /** A look in one repo: the variables say which one, and that's checked like a path. */
    async query<Schema extends z.ZodType>(
      document: string,
      variables: Variables,
      what: string,
      schema: Schema,
    ): Promise<z.output<Schema>> {
      const { owner, name } = variables;
      const init = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: document, variables }),
      };
      const response = await look("/graphql", what, init, { owner, name });
      const { data, errors } = await readJson(response, graphqlSchema);
      const [error] = errors ?? [];
      if (error) {
        const { permissions } = await tokenToLook();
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

/** Enrollment reads only GitHub's account ID and grant metadata. Never relay upstream text. */
export async function verifyPersonalToken(
  app: AppCredential,
  installationId: string,
  token: string,
) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const installation = await createAppClient(app, signal).getInstallation(
    installationId,
  );
  if (!installation.account || String(installation.id) !== installationId)
    return false;
  const response = await send("/user", {
    method: "GET",
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
    redirect: "manual",
    signal,
  });
  if (response.status !== 200) return false;
  const user = z
    .object({ id: z.int().positive() })
    .safeParse(await response.json());
  if (!user.success || user.data.id !== installation.account.id)
    return "Use a classic token from the GitHub account that owns this installation.";

  const grants = new Set(
    response.headers
      .get("x-oauth-scopes")
      ?.split(",")
      .map((scope) => scope.trim()),
  );
  const required = GITHUB_PAT_SCOPES.split(", ");
  const missing = required.filter((scope) => !grants.has(scope));
  const extra = [...grants].filter((scope) => !required.includes(scope));
  // Only echo known scope names. A response header could contain the token.
  const known = new Set([
    "repo:status",
    "repo_deployment",
    "public_repo",
    "repo:invite",
    "security_events",
    "workflow",
    "admin:org",
    "write:org",
    "read:org",
    "manage_runners:org",
    "admin:public_key",
    "write:public_key",
    "read:public_key",
    "admin:repo_hook",
    "write:repo_hook",
    "read:repo_hook",
    "admin:org_hook",
    "gist",
    "read:user",
    "user:email",
    "user:follow",
    "delete_repo",
    "write:discussion",
    "read:discussion",
    "admin:enterprise",
    "manage_runners:enterprise",
    "manage_billing:enterprise",
    "read:enterprise",
    "scim:enterprise",
    "audit_log",
    "read:audit_log",
    "codespace:secrets",
    "copilot",
    "manage_billing:copilot",
    "read:project",
    "admin:gpg_key",
    "write:gpg_key",
    "read:gpg_key",
    "admin:ssh_signing_key",
    "write:ssh_signing_key",
    "read:ssh_signing_key",
    "network_configurations",
    "notifications:read",
    "models:read",
    "read:network_configurations",
  ]);
  const problems = [];
  if (missing.length)
    problems.push(`In Tokens (classic), select ${missing.join(", ")}.`);
  if (extra.length)
    problems.push(
      extra.every((scope) => known.has(scope))
        ? `In Tokens (classic), deselect ${extra.join(", ")}.`
        : "Remove extra scopes. Select only the listed scopes in Tokens (classic).",
    );
  if (problems.length) return problems.join(" ");

  const raw = response.headers.get("github-authentication-token-expiration");
  if (raw === null) return { expiry: null, scopes: GITHUB_PAT_SCOPES };
  const timestamp = raw.replace(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/,
    "$1T$2Z",
  );
  const expiry = z.iso.datetime({ offset: true }).safeParse(timestamp);
  if (!expiry.success || !Number.isFinite(Date.parse(expiry.data)))
    return "GitHub returned an invalid token expiration date.";
  if (Date.parse(expiry.data) <= Date.now()) return "The token has expired.";
  return {
    expiry: new Date(expiry.data).toISOString(),
    scopes: GITHUB_PAT_SCOPES,
  };
}
