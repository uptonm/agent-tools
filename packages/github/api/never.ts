import type { ApiConfig, ApiRoute } from "@agent-tools/internal/api";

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
  if (method === "GET") {
    if (/^\/user(?:\/(?:emails|public_emails))?$/.test(path))
      return "mail addresses of the signed-in account";
    if (temporaryDownloads.some((pattern) => pattern.test(path)))
      return "can return a temporary download address";
  }
  return found.get(`${method} ${path}`);
};
