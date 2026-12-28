import { pathPart, ToolError } from "@agent-tools/internal";
import type { ApiCall, ApiRequest } from "@agent-tools/internal/api";
import {
  isImport,
  personalRoute,
  reservedPath,
  retiredImport,
} from "../personal";
import { parseRepo } from "../refs";
import saved from "./calls.json";

export function refuseRoute(): never {
  throw new ToolError(
    "not_allowed",
    "This GitHub authentication route is not available.",
  );
}

export function authentication(call: ApiCall) {
  if (isImport(call.path)) return "Retired";
  const entry = personalRoute(call.name);
  if (!entry) {
    if (reservedPath(call.path)) refuseRoute();
    return "GitHub App installation";
  }
  if (
    call.method !== entry.method ||
    call.path !== entry.path ||
    call.effect !== entry.effect ||
    call.headers ||
    call.old ||
    call.media !== (entry.json ? "application/json" : undefined) ||
    call.needs.length ||
    call.alternatives ||
    saved.calls.find((each) => each.name === call.name) !== call
  )
    refuseRoute();
  return "Personal access token";
}

/** Bind the target before interpolation. Never authorize a synthesized preview. */
export function bindPersonal(
  call: ApiCall,
  values: Readonly<Record<string, unknown>>,
  requestOf?: () => ApiRequest,
) {
  const mode = authentication(call);
  if (mode === "Retired") throw new ToolError("not_allowed", retiredImport);
  if (mode !== "Personal access token") return;
  const entry = personalRoute(call.name);
  if (!entry) refuseRoute();
  const path = entry.path.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (typeof value !== "string" && typeof value !== "number") refuseRoute();
    const part = String(value);
    if (!part || /[\\/%?#\s]/.test(part) || /^\.+$/.test(part)) refuseRoute();
    return pathPart(part);
  });
  if (entry.path.startsWith("/repos/"))
    parseRepo(`${values.owner}/${values.repo}`);
  const expected = requestOf?.();
  const body = expected?.body;
  const query = expected?.query.toString() ?? "";
  return (request: ApiRequest) => {
    if (
      authentication(call) !== mode ||
      personalRoute(call.name) !== entry ||
      request.method !== entry.method ||
      request.path !== path ||
      request.headers ||
      request.media !== call.media ||
      request.body !== body ||
      request.query.toString() !== query
    )
      refuseRoute();
    return { path, entry, name: call.name };
  };
}
