import { createHash } from "node:crypto";
import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import type { Toolbox } from "../toolboxes";
import { mayCall } from "./may-call";
import { mayAlwaysAllow, type Permissions } from "./permissions";

export const REQUEST_ACCESS = "self_request_tool_access";
export const accessInput = z.strictObject({
  tool: z
    .string()
    .min(1)
    .max(200)
    .describe("Exact tool name from self_list_tools."),
  access: z
    .enum(["ask", "allow"])
    .describe(
      "Ask requires approval on each call. Allow permits ongoing use within existing service and tool limits.",
    ),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe("Why you need ongoing access. The owner sees this."),
});
export const confirmedAccess = accessInput.extend({ confirm: z.literal(true) });
export type AccessInput = z.infer<typeof accessInput>;

/** The same policy is evaluated at request time, at display and under the
 * agent lock. It can only increase one setting. It never calls the target. */
export function requestedChange(
  permissions: Permissions,
  target: { tool: Tool; toolbox: Toolbox },
  input: AccessInput,
) {
  const { tool, toolbox } = target;
  if (
    tool.name !== input.tool ||
    tool.name === REQUEST_ACCESS ||
    (input.access === "allow" && !mayAlwaysAllow(tool))
  )
    return;
  const verdict = mayCall(
    { kind: "agent", isWaiting: false, permissions },
    toolbox,
    tool,
  );
  if (verdict === "run" || (verdict === "ask" && input.access === "ask"))
    return;
  const from = verdict === "ask" ? "Ask" : "Off";
  const to = input.access === "ask" ? "Ask" : "Allow";
  const change = {
    tool: tool.name,
    setting: input.access,
    ...(tool.fromApi && { since: tool.fromApi.since }),
  };
  // Reuse the approval's binding to the state of the resource being changed.
  // Distinguish a deliberate Off from an inherited Off and pin API versions.
  const version = createHash("sha256")
    .update(
      JSON.stringify([
        toolbox.service,
        change,
        from,
        tool.effect,
        tool.careful,
        tool.mostIs,
        tool.fromApi,
        permissions.tools.get(tool.name),
        permissions.toolVersions?.get(tool.name),
      ]),
    )
    .digest("hex");
  return { from, to, change, version };
}
