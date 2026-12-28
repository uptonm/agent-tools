import { ToolError } from "@agent-tools/internal";
import type { ApiCall, ApiRequest } from "@agent-tools/internal/api";
import { parseRepo, pathOf } from "../refs";
import saved from "./calls.json";

// Reviewed separately from the generated catalog. No previews are authorized.
const personal = {
  name: "github_api_activity_list_repo_notifications_for_authenticated_user",
  method: "GET",
  path: "/repos/{owner}/{repo}/notifications",
  mode: "Personal access token",
} as const;

export function refuseRoute(): never {
  throw new ToolError(
    "not_allowed",
    "This GitHub authentication route is not available.",
  );
}

export function authentication(call: ApiCall) {
  if (call.name !== personal.name) {
    if (call.method === personal.method && call.path === personal.path)
      refuseRoute();
    return "GitHub App installation";
  }
  if (
    call.method !== personal.method ||
    call.path !== personal.path ||
    call.effect !== "read" ||
    call.before ||
    call.headers ||
    saved.calls.find((each) => each.name === personal.name) !== call
  )
    refuseRoute();
  return personal.mode;
}

/** Capture the original inputs before interpolation. Never infer permission from a URL. */
export function bindPersonal(
  call: ApiCall,
  values: Readonly<Record<string, unknown>>,
) {
  if (authentication(call) !== personal.mode) return;
  const { owner, repo } = values;
  if (typeof owner !== "string" || typeof repo !== "string") refuseRoute();
  const target = parseRepo(`${owner}/${repo}`);
  if (target.owner !== owner || target.name !== repo) refuseRoute();
  const path = `${pathOf(target)}/notifications`;
  return (request: ApiRequest) => {
    if (
      authentication(call) !== personal.mode ||
      request.method !== personal.method ||
      request.path !== path ||
      request.headers ||
      request.body !== undefined ||
      request.media
    )
      refuseRoute();
    return path;
  };
}
