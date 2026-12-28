import {
  REPLACE_GITHUB_PAT,
  readFields,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import type {
  ApiCall,
  ApiConnector,
  ApiRequest,
} from "@agent-tools/internal/api";
import { z } from "zod";
import { type AppClient, createAppClient } from "../client";
import { appFields, fields } from "../connect";
import { nameOf, parseRepo, pathOf, type Repo } from "../refs";
import {
  isOff,
  isSome,
  nothingIsOn,
  readReposOn,
  type Some,
} from "../repos-on";
import { bindPersonal, refuseRoute } from "./auth";
import saved from "./calls.json";
import { never } from "./never";
import { checkBranch } from "./own";
import rights from "./rights.json";
import { scopeOf } from "./scope";

const connectionFields = {
  installationId: {
    label: "installation",
    kind: "setting",
    required: true,
    help: "Press Connect.",
  },
  reposOn: {
    label: "repos",
    kind: "setting",
    required: false,
    help: "Switch them on.",
  },
} as const;

const calls = saved.calls as readonly Pick<
  ApiCall,
  "method" | "path" | "effect"
>[];
const table = rights as Record<
  string,
  {
    any: boolean;
    needs: readonly { permission: string; access: string }[];
  }
>;

const templateOf = (method: string, path: string) => {
  const parts = path.split("/");
  return calls.find((call) => {
    if (call.method !== method) return false;
    const template = call.path.split("/");
    return (
      template.length === parts.length &&
      template.every((part, index) => {
        const filled = parts[index] ?? "";
        const verb = part.match(/^\{[a-zA-Z0-9_.-]+\}(:[A-Za-z0-9._-]+)$/)?.[1];
        return (
          (part.startsWith("{") && (!verb || filled.endsWith(verb))) ||
          part === filled
        );
      })
    );
  });
};

/** Only this call's right, from the list behind GitHub's docs, through createToken. */
export function permissionsOf(method: string, path: string) {
  const call = templateOf(method, path);
  return permissionsForCall(call);
}

export function permissionsForCall(call?: (typeof calls)[number]) {
  const listed = call ? table[`${call.method} ${call.path}`] : undefined;
  const read = call?.effect === "read" || !call;
  const chosen = listed
    ? listed.any
      ? listed.needs.slice(0, 1)
      : listed.needs
    : [{ permission: "metadata", access: "read" }];
  return Object.fromEntries(
    chosen.map(({ permission, access }) => [
      permission,
      read ? "read" : access,
    ]),
  );
}

const jsonHeaders = {
  accept: "application/vnd.github+json",
  "user-agent": "agent-tools",
  "x-github-api-version": "2022-11-28",
};
const repoIdentity = z.object({ id: z.int(), full_name: z.string() });

const rateLimited = (response: Response) =>
  response.status === 429 ||
  (response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" ||
      response.headers.has("retry-after")));

const unconfirmedChange = () =>
  new ToolError(
    "upstream",
    "GitHub did not confirm the change. Check whether it happened before trying again.",
  );

/** Resolves a repo name with a metadata key restricted to the enabled IDs. */
async function enabledRepo(
  app: AppClient,
  installationId: string,
  enabled: Some<number>,
  repo: Repo,
): Promise<number> {
  const lookup = await app.createToken(installationId, {
    repository_ids: enabled,
    permissions: { metadata: "read" },
  });
  const wanted = nameOf(repo).toLowerCase();
  if (lookup.repositories) {
    const found = lookup.repositories.find(
      ({ full_name }) => full_name.toLowerCase() === wanted,
    );
    if (found && enabled.includes(found.id)) return found.id;
    throw isOff(repo);
  }
  const response = await fetch(`https://api.github.com${pathOf(repo)}`, {
    headers: { ...jsonHeaders, authorization: `Bearer ${lookup.token}` },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.ok) {
    const { data } = repoIdentity.safeParse(await response.json());
    if (data?.full_name.toLowerCase() === wanted && enabled.includes(data.id))
      return data.id;
  } else {
    await response.body?.cancel().catch(() => {});
    if (rateLimited(response))
      throw new ToolError(
        "rate_limited",
        `GitHub rate-limited the repository lookup (HTTP ${response.status}). Wait for the GitHub rate limit to reset, then try again.`,
      );
    if (response.status !== 404)
      throw new ToolError(
        "upstream",
        `GitHub refused the App’s repository lookup (HTTP ${response.status}). Check that the installation can see this repository and GitHub is available.`,
      );
  }
  throw isOff(repo);
}

export const bindSend: NonNullable<ApiConnector["bindSend"]> = (
  call,
  values,
) => {
  const verify = bindPersonal(call, values);
  return verify
    ? (request, context) => dispatch(request, context, verify)
    : send;
};

export const send: ApiConnector["send"] = (request, context) =>
  dispatch(request, context);

async function dispatch(
  request: ApiRequest,
  context: ToolContext,
  verify?: ReturnType<typeof bindPersonal>,
) {
  const personalPath = verify?.(request);
  if (
    Object.keys(request.headers ?? {}).some(
      (name) => name.trim().toLowerCase() === "authorization",
    ) ||
    (!personalPath &&
      (context.githubNotificationsToken ||
        (request.method === "GET" &&
          /^\/repos\/[^/]+\/[^/]+\/notifications\/?$/i.test(request.path))))
  )
    refuseRoute();
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid GitHub API path.");
  }
  const scope = scopeOf(request.path);
  if (!scope || never(request)) {
    throw new ToolError(
      "not_allowed",
      "This GitHub target is not available to API tools.",
    );
  }
  const { installationId, reposOn, ...credential } = await readFields(
    "github",
    { ...fields, ...appFields, ...connectionFields },
    context,
  );
  const app = createAppClient(credential);
  const { account } = await app.getInstallation(installationId);
  const login = account?.login.toLowerCase();
  if (
    !login ||
    [scope.account, scope.repoOwner].some(
      (owner) => owner && owner.toLowerCase() !== login,
    )
  ) {
    throw new ToolError(
      "not_allowed",
      "The GitHub target belongs to a different account.",
    );
  }
  const enabled = readReposOn(reposOn);
  if (!isSome(enabled)) throw nothingIsOn();
  const repository_ids: Some<number> = scope.repository
    ? [
        await enabledRepo(
          app,
          installationId,
          enabled,
          parseRepo(`${scope.repoOwner ?? scope.account}/${scope.repository}`),
        ),
      ]
    : enabled;
  if (personalPath) {
    const address = new URL(personalPath, "https://api.github.com");
    address.search = request.query.toString();
    if (
      address.origin !== "https://api.github.com" ||
      address.pathname !== personalPath ||
      verify?.(request) !== personalPath ||
      !context.githubNotificationsToken
    )
      refuseRoute();
    const token = await context.githubNotificationsToken();
    if (!token) refuseRoute();
    context.dispatchedWith?.("Personal access token");
    const response = await fetch(address, {
      method: "GET",
      headers: { ...jsonHeaders, authorization: `Bearer ${token}` },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new ToolError("upstream", "GitHub did not answer.");
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const http = `HTTP ${response.status}`;
      if (rateLimited(response))
        throw new ToolError(
          "rate_limited",
          `GitHub rate-limited the notifications read (${http}). Wait for the GitHub rate limit to reset, then try again.`,
        );
      if (response.status === 401) {
        await context.observeGitHubNotifications?.("rejected");
        throw new ToolError(
          "unauthorized",
          `GitHub rejected the token (${http}). ${REPLACE_GITHUB_PAT}`,
        );
      }
      if (response.headers.has("x-github-sso"))
        throw new ToolError(
          "not_allowed",
          `GitHub requested organization SSO authorization (${http}). Check Configure SSO for this token in GitHub Settings → Developer settings → Personal access tokens → Tokens (classic).`,
        );
      const scopes = response.headers.get("x-oauth-scopes");
      if (
        response.status === 403 &&
        scopes !== null &&
        !scopes.split(",").some((scope) => scope.trim() === "notifications")
      ) {
        await context.observeGitHubNotifications?.("missing_scope");
        throw new ToolError(
          "unauthorized",
          `GitHub reported that the token lacks the notifications scope (${http}). ${REPLACE_GITHUB_PAT}`,
        );
      }
      if (response.status === 404)
        throw new ToolError(
          "not_found",
          `GitHub could not find the repository for this token (${http}). Check the repository name and whether the account that created the token can open it on GitHub.`,
        );
      if (response.status === 403)
        throw new ToolError(
          "not_allowed",
          `GitHub refused the notifications read (${http}). Check the token’s notifications scope, the token owner’s access to this repository, and whether the organization allows classic tokens.`,
        );
      throw new ToolError(
        "upstream",
        `GitHub did not return notifications (${http}). Check GitHub Status and try the read again on a switched-on repository.`,
      );
    }
    await context.observeGitHubNotifications?.("accepted");
    return { response, secrets: [token, credential.privateKey] };
  }
  const { token } = await app.createToken(installationId, {
    repository_ids,
    permissions: permissionsOf(request.method, request.path),
  });
  await checkBranch(request, (path) =>
    fetch(new URL(path, "https://api.github.com"), {
      headers: { ...jsonHeaders, authorization: `Bearer ${token}` },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    }),
  );
  const address = new URL(request.path, "https://api.github.com");
  address.search = request.query.toString();
  const effect = templateOf(request.method, request.path)?.effect;
  const changingGet =
    request.method === "GET" &&
    (effect === "write" || effect === "destructive");
  context.dispatchedWith?.("GitHub App installation");
  const response = await fetch(address, {
    method: request.method,
    headers: {
      ...request.headers,
      ...jsonHeaders,
      authorization: `Bearer ${token}`,
      ...(request.media &&
        request.body !== undefined && { "content-type": request.media }),
    },
    ...(request.body !== undefined && { body: request.body }),
    redirect: "manual",
    signal: AbortSignal.timeout(
      request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
    ),
  }).catch((error: unknown) => {
    if (changingGet) throw unconfirmedChange();
    throw error;
  });
  if (changingGet && response.status >= 500) {
    await response.body?.cancel().catch(() => {});
    throw unconfirmedChange();
  }
  if (rateLimited(response)) {
    await response.body?.cancel().catch(() => {});
    throw new ToolError(
      "rate_limited",
      `GitHub rate-limited the App request (HTTP ${response.status}). Wait for the GitHub rate limit to reset, then try again.`,
    );
  }
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel().catch(() => {});
    const check =
      response.status === 401
        ? "Check the GitHub App installation in Connectors → GitHub."
        : /^\/repos\/[^/]+\/[^/]+\/stargazers$/.test(request.path)
          ? "Check the App’s Metadata read grant and GitHub’s admin or collaborator restriction on listing stargazers."
          : "Check the GitHub App grant for this endpoint, access to the target, and any GitHub policy for this endpoint.";
    throw new ToolError(
      response.status === 401 ? "unauthorized" : "not_allowed",
      `GitHub refused the App request (HTTP ${response.status}). ${check}`,
    );
  }
  return { response, secrets: [token, credential.privateKey] };
}
