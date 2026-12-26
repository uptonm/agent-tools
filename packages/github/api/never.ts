import type { ApiConfig, ApiRoute } from "@agent-tools/internal/api";
import { scopeOf } from "./scope";

const NEVER: readonly (ApiRoute & { readonly why: string })[] = [
  {
    method: "POST",
    path: "/app-manifests/{code}/conversions",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "PATCH",
    path: "/app/hook/config",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "POST",
    path: "/app/hook/deliveries/{delivery_id}/attempts",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/app/installations/{installation_id}",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "POST",
    path: "/app/installations/{installation_id}/access_tokens",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "PUT",
    path: "/app/installations/{installation_id}/suspended",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/app/installations/{installation_id}/suspended",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/applications/{client_id}/grant",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "POST",
    path: "/applications/{client_id}/token",
    why: "a key of the App that Agent Tools signs in with",
  },
  {
    method: "PATCH",
    path: "/applications/{client_id}/token",
    why: "a key of the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/applications/{client_id}/token",
    why: "a key of the App that Agent Tools signs in with",
  },
  {
    method: "POST",
    path: "/applications/{client_id}/token/scoped",
    why: "a key of the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/installation/token",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "PATCH",
    path: "/user/email/visibility",
    why: "mail addresses of his own account",
  },
  {
    method: "POST",
    path: "/user/emails",
    why: "mail addresses of his own account",
  },
  {
    method: "DELETE",
    path: "/user/emails",
    why: "mail addresses of his own account",
  },
  {
    method: "GET",
    path: "/user/gpg_keys",
    why: "keys of his own account",
  },
  {
    method: "POST",
    path: "/user/gpg_keys",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/user/gpg_keys/{gpg_key_id}",
    why: "keys of his own account",
  },
  {
    method: "DELETE",
    path: "/user/gpg_keys/{gpg_key_id}",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/user/installations",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "GET",
    path: "/user/installations/{installation_id}/repositories",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "PUT",
    path: "/user/installations/{installation_id}/repositories/{repository_id}",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "DELETE",
    path: "/user/installations/{installation_id}/repositories/{repository_id}",
    why: "the App that Agent Tools signs in with",
  },
  {
    method: "GET",
    path: "/user/keys",
    why: "keys of his own account",
  },
  {
    method: "POST",
    path: "/user/keys",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/user/keys/{key_id}",
    why: "keys of his own account",
  },
  {
    method: "DELETE",
    path: "/user/keys/{key_id}",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/user/ssh_signing_keys",
    why: "keys of his own account",
  },
  {
    method: "POST",
    path: "/user/ssh_signing_keys",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/user/ssh_signing_keys/{ssh_signing_key_id}",
    why: "keys of his own account",
  },
  {
    method: "DELETE",
    path: "/user/ssh_signing_keys/{ssh_signing_key_id}",
    why: "keys of his own account",
  },
  {
    method: "GET",
    path: "/",
    why: "the runner refuses a path with an empty part",
  },
];

const found = new Map(
  NEVER.map((entry) => [`${entry.method} ${entry.path}`, entry.why]),
);

const temporaryDownloads = [
  /^\/(?:enterprises|orgs)\/[^/]+\/copilot\/metrics\/reports\//,
  /^\/repos\/[^/]+\/[^/]+\/actions\/(?:artifacts\/[^/]+\/[^/]+|jobs\/[^/]+(?:\/steps\/[^/]+)?\/logs|runs\/[^/]+(?:\/attempts\/[^/]+)?\/logs)$/,
  /^\/repos\/[^/]+\/[^/]+\/dependency-graph\/sbom\/fetch-report\/[^/]+$/,
  /^\/(?:orgs\/[^/]+|user)\/migrations\/[^/]+\/archive$/,
  /^\/repos\/[^/]+\/[^/]+\/(?:tarball|zipball)\/[^/]+$/,
  /^\/repos\/[^/]+\/[^/]+\/(?:contents\/[^/]+|readme(?:\/[^/]+)?|license)$/,
];

export const never: ApiConfig["never"] = ({ method, path }) => {
  const listed = found.get(`${method} ${path}`);
  if (listed) return listed;
  const relative = path.replace(
    /^\/(?:repos\/[^/]+\/[^/]+|(?:orgs|users)\/[^/]+)(?=\/|$)/,
    "",
  );
  if (method === "PUT" && /^\/pulls\/[^/]+\/merge-async$/.test(relative))
    return "already made by github_merge_pr";
  if (method === "POST" && relative === "/dispatches")
    return "workflows start through github_start_workflow";
  if (method === "POST" && /^\/actions\/runs\/[^/]+\/approve$/.test(relative))
    return "approves running code from a fork";
  if (
    (method === "PATCH" || method === "DELETE") &&
    /^\/git\/refs(?:\/|$)/.test(relative)
  )
    return "requires a ref with multiple path parts";
  if (method === "POST" && /^\/branches\/[^/]+\/rename$/.test(relative))
    return "the new name has no branch whose protection can be checked";
  if (
    (method === "POST" &&
      /^\/code-scanning\/(?:alerts\/[^/]+\/autofix\/commits|agentic-autofixes)$/.test(
        relative,
      )) ||
    (method === "PUT" && /^\/pulls\/[^/]+\/update-branch$/.test(relative)) ||
    (method === "PATCH" && /^\/releases\/[^/]+$/.test(relative)) ||
    (["PUT", "PATCH"].includes(method) && relative === "/import")
  )
    return "the call cannot prove the destination ref and its rules";
  if (
    /^\/agents\/repos\/[^/]+\/[^/]+\/(?:pulls\/[^/]+\/agent-merge|tasks|automations(?:\/[^/]+(?:\/tasks)?)?)$/.test(
      path,
    ) &&
    ["POST", "PUT", "PATCH"].includes(method)
  )
    return "delegates changes without a fixed destination branch";
  if (method === "GET") {
    if (/^\/user(?:\/(?:emails|public_emails))?$/.test(path))
      return "mail addresses of the signed-in account";
    if (temporaryDownloads.some((pattern) => pattern.test(path)))
      return "can return a temporary download address";
    if (/^\/(?:events|received_events)(?:\/|$)/.test(relative))
      return "a feed mixes issue, pull request and repository content in one answer";
    if (/^\/orgs\/[^/]+\/insights\/api\/[^/]+\/[^/]+\/[^/]+$/.test(path))
      return "the request selects an actor that the installation does not identify";
  }
  if (/^\/(?:hooks|deploy-hooks)(?:\/|$)/.test(relative))
    return "webhook addresses, signing secrets and delivered payloads";
  if (
    (/^\/(?:properties\/)?installations?(?:\/|$)/.test(relative) ||
      /^\/(?:app|user)\/installations(?:\/|$)/.test(path)) &&
    path !== "/installation/repositories"
  )
    return "an installation or the App Agent Tools uses to sign in";
  if (
    /^\/actions\/runners\/(?:registration-token|remove-token|generate-jitconfig)$/.test(
      relative,
    ) ||
    /^\/user\/codespaces\/[^/]+\/exports?(?:\/|$)/.test(path)
  )
    return "issues an enrollment credential or exports data outside the tool";
  if (method === "POST" && /\/repos\/[^/]+\/[^/]+\/keys$/.test(path))
    return "registers a deploy key with independent repository access";
  if (
    /^\/(?:saml|scim|sso|personal-access-tokens|personal-access-token-requests|transfer)(?:\/|$)/.test(
      relative,
    ) ||
    (method !== "GET" && /^\/actions\/oidc(?:\/|$)/.test(relative)) ||
    (method === "PATCH" && /^\/(?:orgs\/[^/]+|repos\/[^/]+\/[^/]+)$/.test(path))
  )
    return "can change sign-in or credentials for an account";
  if (
    method === "POST" &&
    /^\/(?:forks|generate|security-advisories\/[^/]+\/forks)$/.test(relative)
  )
    return "can create a repository in another account that the connection does not prove";
  if (!scopeOf(path))
    return "the connected installation does not prove who owns this target";
  return undefined;
};
