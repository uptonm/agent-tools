import type { GitHubCredential } from "@agent-tools/internal";
import { defineTool, type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { loadApi } from "../access/api-catalog";
import { type AgentAccess, isStopped, mayCall } from "../access/may-call";
import { connectedConnectors } from "../calls/connected";
import {
  appCredential,
  credentialFor,
  notificationsCredential,
} from "../calls/github-credentials";
import { findAgent } from "../db/agents";
import { type AnyToolbox, isOwn, toolboxes } from "../toolboxes";

const input = z.strictObject({
  service: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe("Exact service ID from services, such as cloudflare or self."),
  tool: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("Only this exact tool name, such as self_list_tools."),
  cursor: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("Continue from nextCursor with the same filters."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .default(100)
    .describe("How many tools to return across all groups, up to 200."),
});

const accessOf = { refuse: "off", ask: "ask", run: "allow" } as const;

/** Keep the access decision separate from whether the connection can serve it. */
export function catalogEntry(
  caller: AgentAccess,
  box: AnyToolbox,
  tool: Tool,
  unavailable: boolean,
  personal?: GitHubCredential,
) {
  const access = accessOf[mayCall(caller, box, tool)];
  const githubCredential =
    personal && credentialFor(tool, appCredential(!unavailable), personal);
  const status =
    access === "off"
      ? "disabled"
      : tool.onCallingMachine
        ? "cli_only"
        : unavailable
          ? "connection_unavailable"
          : tool.apiDetails?.missing.length
            ? "insufficient_permissions"
            : githubCredential?.state === "blocked"
              ? "credential_blocked"
              : access === "ask"
                ? "approval_required"
                : "allowed";
  // Only registration metadata, never inputs, account details or grant names.
  return {
    name: tool.name,
    effect: tool.effect,
    access,
    status,
    ...(githubCredential && { githubCredential }),
  };
}

/** Unlike find_tools, this includes disconnected services and ungranted APIs.
 * The index and cursor use public names so permissions can change between
 * pages without moving tools. No per-agent data is cached. */
export async function inventory({
  service,
  tool,
}: Pick<z.output<typeof input>, "service" | "tool">) {
  const boxes = toolboxes.filter((box) => !service || box.service === service);
  return Promise.all(
    boxes.map(async (box) => {
      const api = isOwn(box) ? undefined : await loadApi(box);
      const tools = [
        ...box.tools.filter((item) => !item.fromApi),
        ...(api?.tools ?? []),
      ];
      return {
        box,
        tools: tool ? tools.filter((item) => item.name === tool) : tools,
      };
    }),
  );
}

export const listTools = defineTool({
  name: "self_list_tools",
  title: "Check its access to every tool",
  description:
    "List all tools with permission settings, including disabled tools, for your own agent. The first page lists services and counts. Pass nextCursor as cursor until absent, or narrow by service (e.g. cloudflare) or exact tool (e.g. self_update_profile). Access is off, ask for approval, or allow. Status also flags unavailable connections, missing API rights and CLI-only tools. This checks saved settings only. It never tests connections, runs listed tools or grants access. If enabled, use self_request_tool_access to ask the owner for ongoing access to one tool.",
  effect: "read",
  startsOff: true,
  input,
  async run(query, { userId, calledBy }) {
    const caller =
      calledBy && "agentId" in calledBy
        ? await findAgent(userId, calledBy.agentId)
        : undefined;
    if (!caller || isStopped(caller)) {
      throw new ToolError(
        "not_allowed",
        "Only an active agent can see its own tool access.",
      );
    }
    const [items, connected] = await Promise.all([
      inventory(query),
      connectedConnectors(userId),
    ]);
    const services = items.flatMap(({ box, tools }) =>
      tools.length ? [{ service: box.service, count: tools.length }] : [],
    );
    const matches = items.flatMap(({ box, tools }) =>
      tools.map((tool) => ({ box, tool })),
    );
    const start = query.cursor
      ? matches.findIndex(({ tool }) => tool.name === query.cursor) + 1
      : 0;
    if (query.cursor && !start) {
      throw new ToolError(
        "invalid_input",
        "Unknown cursor for these filters. Start again without a cursor.",
      );
    }
    const page = matches.slice(start, start + query.limit);
    const nextCursor =
      start + page.length < matches.length ? page.at(-1)?.tool.name : undefined;
    const personal = page.some(({ box }) => box.service === "github")
      ? await notificationsCredential(userId)
      : undefined;
    const groups = [...Map.groupBy(page, ({ box }) => box)].map(
      ([box, rows]) => {
        const connection = isOwn(box)
          ? box.tools.some((tool) => tool.onCallingMachine)
            ? "cli_only"
            : "not_required"
          : connected.some((each) => each.service === box.service)
            ? "connected"
            : "unavailable";
        return {
          service: box.service,
          label: box.label,
          connection,
          tools: rows.map(({ tool }) =>
            catalogEntry(
              caller,
              box,
              tool,
              connection === "unavailable",
              box.service === "github" ? personal : undefined,
            ),
          ),
        };
      },
    );
    return {
      total: matches.length,
      ...(nextCursor && { nextCursor }),
      note: "Access is your effective permission for each tool. Connected means configured. Insufficient permissions means a required API right is outside the connector's declared scopes. Live grants, connection health and resource access are unverified.",
      ...(!query.cursor && { services }),
      groups,
    };
  },
});
