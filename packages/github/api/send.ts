import {
  githubNotificationRefusals,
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
import { isImport, reservedPath, retiredImport } from "../personal";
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
  // These GETs expose public data to installations. Their optional user
  // permissions cannot be included when minting an installation token.
  if (
    call?.method === "GET" &&
    [
      "/users/{username}/starred",
      "/users/{username}/subscriptions",
      "/users/{username}/keys",
    ].includes(call.path)
  )
    return { metadata: "read" };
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

function notificationsRefusal(
  response: Response,
): keyof typeof githubNotificationRefusals | undefined {
  if (rateLimited(response))
    return response.status === 429 ? "rate_limit_429" : "rate_limit_403";
  if (response.status === 401) return "rejected";
  if (response.status === 404) return "target_missing";
  if (response.status !== 403) return;
  if (response.headers.has("x-github-sso")) return "sso";
  const scopes = response.headers.get("x-oauth-scopes");
  if (
    scopes !== null &&
    !scopes.split(",").some((scope) => scope.trim() === "notifications")
  )
    return "missing_scope";
  return "forbidden";
}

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
    if (response.status >= 500)
      throw new ToolError(
        "upstream",
        `GitHub could not complete the App’s repository lookup (HTTP ${response.status}). Check GitHub Status and try again.`,
      );
  }
  throw isOff(repo);
}

export const bindSend: NonNullable<ApiConnector["bindSend"]> = (
  call,
  values,
  requestOf,
) => {
  const verify = bindPersonal(call, values, requestOf);
  if (verify)
    return (request, context) => dispatch(request, context, call, verify);
  const original = saved.calls.find((row) => row.name === call.name);
  // The API runner builds a GET preview from the reviewed before row.
  if (
    original !== call &&
    !(
      original?.before &&
      call.method === "GET" &&
      call.effect === "read" &&
      original.path === call.path &&
      original.before.inputs === call.inputs
    )
  )
    refuseRoute();
  const expected = requestOf?.();
  const path = expected?.path;
  return async (request, context) => {
    if (
      !expected ||
      request !== expected ||
      request.method !== call.method ||
      request.path !== path
    )
      refuseRoute();
    return dispatch(request, context, call);
  };
};

// The generic interface requires a sender. Only a bound call may send.
export const send: ApiConnector["send"] = async () => refuseRoute();

async function dispatch(
  request: ApiRequest,
  context: ToolContext,
  route: ApiCall,
  verify?: ReturnType<typeof bindPersonal>,
) {
  const personal = verify?.(request);
  if (isImport(request.path)) throw new ToolError("not_allowed", retiredImport);
  if (
    Object.keys(request.headers ?? {}).some(
      (name) => name.trim().toLowerCase() === "authorization",
    ) ||
    (!personal &&
      (context.githubNotificationsToken || reservedPath(request.path))) ||
    (personal && !context.githubNotificationsToken)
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
  const byId = personal?.entry.path.startsWith("/users/{user_id}/");
  if (
    personal &&
    ((request.path.startsWith("/users/") && account?.type !== "User") ||
      (request.path.startsWith("/orgs/") && account?.type !== "Organization"))
  )
    refuseRoute();
  const login =
    byId && account ? String(account.id) : account?.login.toLowerCase();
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
  if (personal) {
    const { path, entry, name } = personal;
    const address = new URL(path, "https://api.github.com");
    address.search = request.query.toString();
    if (
      address.origin !== "https://api.github.com" ||
      address.pathname !== path ||
      verify?.(request).entry !== entry ||
      !context.githubNotificationsToken
    )
      refuseRoute();
    const body = request.body;
    const token = await context.githubNotificationsToken(name, entry.scopes);
    if (!token) refuseRoute();
    context.dispatchedWith?.("Personal access token");
    const response = await fetch(address, {
      method: entry.method,
      headers: {
        ...jsonHeaders,
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body }),
      redirect: "manual",
      signal: AbortSignal.timeout(entry.effect === "read" ? 15_000 : 30_000),
    }).catch(() => {
      if (entry.effect !== "read") throw unconfirmedChange();
      throw new ToolError("upstream", "GitHub did not answer.");
    });
    const notificationRead =
      entry.scopes === "notifications" && entry.method === "GET";
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (entry.effect !== "read" && response.status >= 500)
        throw unconfirmedChange();
      if (notificationRead || response.status === 401) {
        const refusal = notificationsRefusal(response);
        if (refusal) {
          await context.observeGitHubNotifications?.(refusal);
          const { code, reason } = githubNotificationRefusals[refusal];
          throw new ToolError(code, reason);
        }
      }
      if (rateLimited(response))
        throw new ToolError(
          "rate_limited",
          "GitHub rate-limited the personal token. Wait for the rate limit to reset.",
        );
      throw new ToolError(
        response.status === 403
          ? "not_allowed"
          : response.status === 404
            ? "not_found"
            : "upstream",
        response.status === 403 && response.headers.has("x-github-sso")
          ? `GitHub requires SSO for ${entry.method} ${entry.path} (HTTP 403). Use Configure SSO for this personal token on GitHub.`
          : `GitHub refused ${entry.method} ${entry.path} with the personal token (HTTP ${response.status}). Check target access, organization policy and scopes (${entry.scopes}).`,
      );
    }
    if (notificationRead)
      await context.observeGitHubNotifications?.("accepted");
    return { response, secrets: [token, credential.privateKey] };
  }
  const permissions = permissionsForCall(route);
  const { token } = await app.createToken(installationId, {
    repository_ids,
    permissions,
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
  const effect = route.effect;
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
        : `Check the installation grants for ${route.method} ${route.path} (${Object.entries(
            permissions,
          )
            .map(([name, level]) => `${name}=${level}`)
            .join(", ")}), target access and organization policy.`;
    throw new ToolError(
      response.status === 401 ? "unauthorized" : "not_allowed",
      `GitHub refused the App request (HTTP ${response.status}). ${check}`,
    );
  }
  return { response, secrets: [token, credential.privateKey] };
}
