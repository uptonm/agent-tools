import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";

export const userId = z.string().regex(/^user_[a-zA-Z0-9]+$/);
export const groupId = z.string().regex(/^(sia|sua)_[a-zA-Z0-9]+$/);
const eventId = z
  .string()
  .regex(/^\d+:[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);

// All calls in this slice require a verified Development instance.
export const developmentCalls = Object.freeze({
  instance: "GET /instance",
  domains: "GET /domains",
  users: "GET /users",
  count: "GET /users/count",
  user: "GET /users/{id}",
  remove: "DELETE /users/{id}",
  logs: "GET /logs",
  events: "GET /logs/groups/{id}/events",
  detail: "GET /logs/{id}",
} as const);
export type Call = keyof typeof developmentCalls;

export function route(call: Call, id?: string) {
  if (!Object.hasOwn(developmentCalls, call))
    throw new ToolError("not_allowed", "Unknown Clerk call.");
  const template = developmentCalls[call];
  const schema =
    call === "events" ? groupId : call === "detail" ? eventId : userId;
  const path = template.slice(template.indexOf(" ") + 1);
  if (
    id === undefined
      ? path.includes("{id}")
      : !path.includes("{id}") || !schema.safeParse(id).success
  ) {
    throw new ToolError("invalid_input", "Invalid Clerk ID.");
  }
  return {
    path: id === undefined ? path : path.replace("{id}", pathPart(id)),
    write: template.startsWith("DELETE "),
  };
}
