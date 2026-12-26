import type { ApiConfig } from "@agent-tools/internal/api";

const crossProjectLists = [
  /^\/v4\/aliases$/,
  /^\/v1\/microfrontends\/groups(?:\/|$)/,
  /^\/v1\/domains\/[^/]+\/project-domains$/,
  /^\/v[12]\/teams\/[^/]+\/feature-flags\/(?:settings|flags)$/,
  /^\/v1\/access-groups(?:\/[^/]+(?:\/projects)?)?$/,
  /^\/v1\/env(?:\/[^/]+)?$/,
  /^\/v1\/observability\/manage\/configuration\/projects$/,
  /^\/v1\/security\/firewall\/(?:config|team-config(?:\/(?!projects$)[^/]+)?)$/,
  /^\/v2\/connect\/connectors\/[^/]+\/projects$/,
  /^\/v1\/connect\/networks(?:\/|$)/,
  /^\/storage\/stores\/[^/]+$/,
  /^\/v2\/vercel-ci\/(?:branches|invocations)$|^\/v1\/vercel-ci\/log-search$/,
];

/** His own keys, the sign-in exchange, and deleting the account he signs in with. */
export const never: ApiConfig["never"] = ({ method, path }) => {
  if (method !== "GET" && /^\/v\d+\/teams\/[^/]+\/members(?:\/|$)/.test(path))
    return "manages membership and roles of the connected team";
  if (
    method === "GET" &&
    /^\/v1\/integrations\/configurations?(?:\/|$)/.test(path)
  )
    return "includes the installation Agent Tools uses to sign in";
  if (method === "GET" && crossProjectLists.some((route) => route.test(path)))
    return "can return data for projects across the team";
  if (
    path === "/v1/integrations/sso/token" ||
    path === "/v2/oauth/access_token"
  )
    return "the sign-in exchange, which would sign in as you";
  if (method === "POST" && /^\/v1\/connect\/token\/[^/]+$/.test(path))
    return "issues a connector access token as the signed-in requester";
  if (
    method === "POST" &&
    /^\/v1\/installations\/[^/]+\/credentials\/(?:rotate|revoke)$/.test(path)
  )
    return "can change the credential Agent Tools signs in with";
  if (/^\/v\d+\/user\/tokens(?:\/|$)/.test(path))
    return "a key to the whole account";
  if (method === "DELETE" && path === "/v1/user")
    return "the account that you sign in with";
  if (
    method === "GET" &&
    (/^\/v[23]\/teams\/[^/]+(?:\/members)?$/.test(path) ||
      path === "/v3/events")
  )
    return "can return a code that lets someone join a team";
  if (
    method === "GET" &&
    /^\/(?:v1\/(?:log-)?drains(?:\/[^/]+)?|v2\/integrations\/log-drains)$/.test(
      path,
    )
  )
    return "can return drain endpoints, authentication headers and signing secrets";
  if (path === "/v2/" || path.endsWith("/"))
    return "the runner refuses a path with an empty part";
  if (
    path === "/v1/projects/traces/session" ||
    /\/drives\/[^/]+\/fs\/export$/.test(path)
  )
    return "issues a standalone trace token or exports unfiltered drive files";
  if (
    /^\/v\d+\/organizations(?:\/|$)|^\/v\d+\/[^/]+\/[^/]+\/[^/]+\/(?:blobs|manifests|tags)(?:\/|$)/.test(
      path,
    )
  )
    return "the connection does not prove the organization or registry team";
  if (
    path === "/v2/teams" ||
    path === "/v1/integrations/git-namespaces" ||
    /^\/v1\/vercel-ci\/(?:repository-settings|task-analyses)(?:\/|$)/.test(
      path,
    ) ||
    /^\/v1\/integrations\/(?:search-repo|integration\/[^/]+\/products)(?:\/|$)/.test(
      path,
    ) ||
    /^\/v1\/registrar\/domains\/(?:search|availability|price)$/.test(path)
  )
    return "the connection does not prove the team, Git account or repository selected here";
  if (
    /^\/v\d+\/(?:installations|integrations\/installations)(?:\/|$)|^\/v\d+\/integrations\/configuration\/resolve$/.test(
      path,
    )
  )
    return "works on an integration installation rather than a project of the connected team";
  if (
    /^\/(?:v1\/webhooks|v1\/projects\/[^/]+\/(?:deploy-hooks|protection-bypass)|v1\/teams\/[^/]+\/invites|v1\/registrar\/domains\/[^/]+\/auth-code|aliases\/[^/]+\/protection-bypass)(?:\/|$)/.test(
      path,
    )
  )
    return "can hand out an address, code or credential that lets someone in";
  if (
    /^\/(?:v\d+\/(?:kms|api-keys)|ai-gateway\/byok-credentials|v1\/(?:global-config\/[^/]+|integrations\/resources\/[^/]+|projects\/[^/]+)\/token|v1\/projects\/[^/]+\/feature-flags\/(?:sdk-keys|overrides\/sign))(?:\/|$)/.test(
      path,
    )
  )
    return "issues or changes a credential that can be used outside Agent Tools";
  if (
    /^\/v1\/teams\/[^/]+\/(?:dsync-roles|members\/teams\/join)$|^\/projects\/[^/]+\/transfer-request(?:\/|$)|^\/projects\/transfer-request(?:\/|$)/.test(
      path,
    )
  )
    return "can change sign-in or move resources across accounts";
  if (method !== "GET" && method !== "HEAD") {
    if (
      /^\/v[234]\/sandboxes(?:\/[^/]+\/fork|\/sessions\/[^/]+\/cmd)?$/.test(
        path,
      ) ||
      (method === "PATCH" && /^\/v2\/sandboxes\/[^/]+$/.test(path))
    )
      return "sandbox sources and environment settings can carry passwords and variables";
    if (
      /^\/v1\/connect\/authorize\/[^/]+$|^\/v7\/domains$|^\/v1\/storage\/stores\/integration\/direct$/.test(
        path,
      )
    )
      return "can grant another service access or receive a credential inside a request body";
    if (
      /^\/v\d+\/vcr\/repository\/[^/]+\/permissions(?:\/|$)|^\/v\d+\/teams\/[^/]+\/request$/.test(
        path,
      )
    )
      return "can grant or request access outside the connected team";
    if (
      /^\/v\d+\/teams(?:\/[^/]+)?$|^\/v\d+\/registrar\/domains\/[^/]+\/(?:transfer|nameservers)$/.test(
        path,
      )
    )
      return "can change sign-in, production routing or the team's identity settings";
    if (
      /^\/v\d+\/(?:deployments|aliases|certs|global-config|connect\/(?:connectors|networks)|integrations\/configuration)(?:\/|$)|^\/v1\/domains\/records\/[^/]+$|^\/v1\/env$|^\/storage\/stores\/blob\/[^/]+$/.test(
        path,
      )
    )
      return "does not prove this change leaves Agent Tools' project and sign-in intact";
    if (
      /^\/v\d+\/(?:log-drains|drains|integrations\/log-drains)(?:\/|$)/.test(
        path,
      )
    )
      return "can redirect logs and authentication headers to another recipient";
    if (
      /^\/v1\/(?:perimeters|security\/attack-mode|security\/firewall\/team-config)(?:\/|$)|^\/v1\/security\/firewall\/config\/[^/]+(?:\/activate)?$/.test(
        path,
      )
    )
      return "can change protection for Agent Tools without naming its project";
  }
  return undefined;
};
