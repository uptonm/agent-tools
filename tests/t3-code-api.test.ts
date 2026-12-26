import { expect, onTestFinished, test } from "bun:test";
import { generate } from "@agent-tools/api-tools/generate";
import {
  MachineCordoned,
  type ToolContext,
  type ToolEffect,
} from "@agent-tools/internal";
import type { ApiRoute } from "@agent-tools/internal/api";
import { mayCall } from "../apps/mcp/access/may-call";
import {
  change,
  mayAlwaysAllow,
  NOTHING,
} from "../apps/mcp/access/permissions";
import { firstPresets } from "../apps/mcp/access/presets";
import { t3Code } from "../packages/t3-code";
import { api } from "../packages/t3-code/api";
import { config, prepareSource } from "../packages/t3-code/api/config";
import description from "../packages/t3-code/api/description.json";
import { reviewed } from "../packages/t3-code/api/groups";
import names from "../packages/t3-code/api/names.json";
import source from "../packages/t3-code/api/openapi.json";
import reviews from "../packages/t3-code/api/reviews.json";
import { startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { PROJECT } from "./fake-t3-code-data";

const found = async (name: string) => {
  const { loadApi } = await import("../apps/mcp/access/api-catalog");
  const loaded = await loadApi(t3Code);
  const tool = loaded?.byName.get(`t3-code_api_${name}`);
  if (!tool || !loaded) throw new Error(`Missing ${name}.`);
  return { tool, toolbox: loaded.toolbox };
};

const mode = "approval-required";
const workerProvider = "claudeAgent-workers";
const workerModel = "claude-opus-5-6";
const launch = {
  projectId: PROJECT,
  title: "Example task",
  modelSelection: JSON.stringify({
    instanceId: workerProvider,
    model: workerModel,
  }),
  runtimeMode: mode,
  message: "Whole first line.\nWhole second line.",
  confirm: true,
};

function site() {
  const fake = startFakeT3Code();
  onTestFinished(() => fake.stop());
  const token = fake.signIn();
  const ctx: ToolContext = {
    userId: "test",
    keys: {
      read: async () => ({ address: T3_CODE_ADDRESS, accessToken: token }),
    },
  };
  return { fake, ctx, token };
}

test("the generated catalog has the reviewed Reads and a warning for every Write", () => {
  const reviewedCalls = Object.assign(
    {},
    ...Object.values(reviewed).map(({ calls }) => calls),
  );
  expect(api.calls.filter(({ effect }) => effect === "read")).toHaveLength(18);
  expect(api.calls.filter(({ effect }) => effect !== "read")).toHaveLength(24);
  expect(api.calls.length + api.leftOut.length).toBe(68);
  for (const call of api.calls) {
    const [effect, warning] = reviewedCalls[
      call.path.slice("/mcp/".length)
    ] as [ToolEffect, string?];
    expect(call.effect).toBe(effect);
    expect(call.careful).toBe(warning ?? false);
  }
});

test("the shared generator reproduces the pinned MCP catalog", () => {
  const fresh = generate(
    "t3-code",
    config,
    prepareSource(JSON.stringify(source)),
    description.date,
    {
      previous: { description, names, reviews },
    },
  );
  expect(fresh.calls).toEqual([...api.calls]);
  expect(fresh.leftOut).toEqual([...api.leftOut]);
});

test("excluded tools cannot reach T3 Code even when sent directly", async () => {
  const { fake, ctx } = site();
  const excluded = [
    "request_secret",
    "t3_environment_link",
    "t3_thread_handoff",
    "t3_mcp_server_update",
    "t3_environment_preferences_update",
    "t3_attachment_prepare_upload",
    "run_scheduled_task_now",
    "write_pull_request_guides",
    "watch_pull_request",
    "t3_thread_send_attachments",
    "t3_attachment_discard",
    "pull_request_read",
    "pull_request_list",
    "pull_request_create",
    "pull_request_update",
    "pull_request_respond",
    "pull_request_review",
    "pull_request_merge",
    "ci_logs",
    "ci_rerun",
    "t3_project_create",
    "t3_project_update",
    "t3_project_delete",
    "t3_project_clone",
    "t3_theme_set",
    "t3_environment_unlink",
  ];
  for (const name of excluded) {
    const path = `/mcp/${name}`;
    const route = api.leftOut.find((each) => each.path === path);
    if (!route) throw new Error(`Missing exclusion for ${name}.`);
    expect(api.config.never(route)).toBeTruthy();
    expect(api.calls.some((call) => call.path === path)).toBe(false);
    await expect(
      api.send({ ...route, query: new URLSearchParams() }, ctx),
    ).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
  expect(fake.state.asked).toEqual([]);
});

test("a route cannot change its method or send extra inputs", async () => {
  const { fake, ctx } = site();
  const path = "/mcp/t3_environment_read";
  const query = new URLSearchParams();
  await expect(
    api.send({ path, method: "POST", query }, ctx),
  ).rejects.toMatchObject({ code: "not_allowed" });
  await expect(
    api.send(
      { path, method: "GET", query, body: '{"environmentId":"other"}' },
      ctx,
    ),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(fake.state.asked).toEqual([]);
});

test("workers are Off in all presets and Allow still requires one approval", async () => {
  for (const name of [
    "t3_thread_launch",
    "t3_thread_send",
    "t3_thread_configure",
    "t3_pending_request",
    "t3_queue",
  ]) {
    const { tool, toolbox } = await found(name);
    const group = tool.fromApi?.group;
    if (!group) throw new Error("The tool has no group.");
    const agent = (permissions: typeof NOTHING) => ({
      kind: "agent" as const,
      isWaiting: false,
      permissions,
    });
    for (const permissions of [
      NOTHING,
      ...firstPresets().map((preset) => preset.permissions),
    ]) {
      expect(mayCall(agent(permissions), toolbox, tool)).toBe("refuse");
    }
    expect(
      mayCall(
        agent(
          change(NOTHING, {
            tool: tool.name,
            setting: "allow",
            since: tool.fromApi?.since ?? 0,
          }),
        ),
        toolbox,
        tool,
      ),
    ).toBe("ask");
    expect(
      mayCall(
        agent(
          change(NOTHING, {
            group,
            setting: { reads: "allow", writes: "allow", upTo: api.update },
          }),
        ),
        toolbox,
        tool,
      ),
    ).toBe("ask");
    expect(mayAlwaysAllow(tool)).toBe(false);
  }
});

test("an updated API call is Off until its new version is granted", async () => {
  const { tool, toolbox } = await found("t3_environment_read");
  const since = tool.fromApi?.since;
  if (!since) throw new Error("The tool has no version.");
  const permissions = change(NOTHING, {
    tool: tool.name,
    setting: "allow",
    since,
  });
  const caller = { kind: "agent" as const, isWaiting: false, permissions };
  expect(mayCall(caller, toolbox, tool)).toBe("run");
  expect(
    mayCall(caller, toolbox, {
      ...tool,
      fromApi: { group: "t3-code/machine-settings", since: since + 1 },
    }),
  ).toBe("refuse");
});

test("launch refuses Full access and hidden provider controls before dispatch", async () => {
  const { fake, ctx } = site();
  const { tool } = await found("t3_thread_launch");
  await expect(
    tool.run({ ...launch, confirm: false }, ctx),
  ).rejects.toMatchObject({ code: "confirmation_required" });
  await expect(
    tool.run({ ...launch, runtimeMode: "full-access" }, ctx),
  ).rejects.toMatchObject({ code: "invalid_input" });
  await expect(
    api.send(
      {
        path: "/mcp/t3_thread_launch",
        method: "PATCH",
        query: new URLSearchParams(),
        body: JSON.stringify({
          projectId: "demo",
          title: "Example task",
          modelSelection: { instanceId: "provider", model: "test-model" },
          message: "Example",
          runtimeMode: "full-access",
        }),
      },
      ctx,
    ),
  ).rejects.toMatchObject({ code: "invalid_input" });
  await expect(
    tool.run(
      {
        ...launch,
        modelSelection: '{"instanceId":"provider","model":"test","options":{}}',
      },
      ctx,
    ),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(fake.state.asked).toEqual([]);
});

test("a change with no answer is sent once", async () => {
  const { fake, ctx } = site();
  let attempts = 0;
  fake.state.instead = (path) => {
    if (path !== "/mcp") return;
    attempts++;
    return new Response("", { status: 503 });
  };
  const { tool } = await found("t3_thread_launch");
  await expect(tool.run(launch, ctx)).rejects.toMatchObject({
    code: "upstream",
  });
  expect(attempts).toBe(1);
});

test("an approved launch still checks the machine's cordon at dispatch", async () => {
  const { fake, ctx } = site();
  const { tool } = await found("t3_thread_launch");
  await expect(
    tool.run(launch, {
      ...ctx,
      dispatchOnMachine: async ({ name }) => {
        expect(name).toBe("workshop");
        throw new MachineCordoned();
      },
    }),
  ).rejects.toMatchObject({
    code: "not_allowed",
    message: expect.stringContaining("cordoned"),
  });
  expect(fake.state.asked).not.toContain("t3_thread_launch");
});

test("an approval shows the worker settings and the whole message", async () => {
  const { fake, ctx } = site();
  const { tool } = await found("t3_thread_launch");
  const shown = await tool.describe?.(launch, ctx);
  expect(shown?.preview).toContain("Machine: workshop");
  expect(shown?.preview).toContain(`Project: agent-tools (${PROJECT})`);
  expect(shown?.preview).toContain(
    `Model: Claude Opus 5.6 (${workerModel}) · ${workerProvider}`,
  );
  expect(shown?.preview).toContain(`Mode: ${mode}`);
  const request = tool.apiDetails?.requestOf(launch) ?? "";
  expect(request).toContain("MCP tools/call · t3_thread_launch");
  expect(request).toContain(JSON.stringify(launch.message));
  expect(fake.state.used.map(({ tool }) => tool).sort()).toEqual([
    "orchestrator_capabilities",
    "t3_environment_read",
    "t3_project_read",
  ]);
});

const rpc = (structuredContent: unknown) =>
  Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent } });

const thread = (id = "thread", overrides = {}) => ({
  threadId: id,
  title: `Worker ${id}`,
  projectId: PROJECT,
  providerInstanceId: workerProvider,
  model: workerModel,
  runtimeMode: "auto-accept-edits",
  interactionMode: "plan",
  ...overrides,
});

const sendApi = (
  ctx: ToolContext,
  route: ApiRoute,
  input: Record<string, unknown>,
) =>
  api.send(
    {
      method: route.method,
      path: route.path,
      query: new URLSearchParams(),
      body: JSON.stringify(input),
    },
    ctx,
  );
const routeOf = (name: string) => {
  const route = api.calls.find(({ path }) => path === `/mcp/${name}`);
  if (!route) throw new Error(`Missing route for ${name}.`);
  return route;
};

test("launch refuses a personal provider entry before dispatch", async () => {
  const { fake, ctx } = site();
  const { tool } = await found("t3_thread_launch");
  await expect(
    tool.run(
      {
        ...launch,
        modelSelection: JSON.stringify({
          instanceId: "claudeAgent",
          model: workerModel,
        }),
      },
      ctx,
    ),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(fake.state.asked).toEqual([]);
});

test("configure refuses to switch to a personal provider entry", async () => {
  const { fake, ctx } = site();
  await expect(
    sendApi(ctx, routeOf("t3_thread_configure"), {
      threadId: "thread",
      modelSelection: { instanceId: "claudeAgent", model: workerModel },
    }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(fake.state.asked).toEqual([]);
});

test("a message cannot reach a thread on a personal provider entry", async () => {
  const { fake, ctx } = site();
  const seen: string[] = [];
  fake.state.instead = (path, request) => {
    if (path !== "/mcp") return;
    seen.push(request.headers.get("mcp-name") ?? "");
    return rpc({
      thread: thread("thread", { providerInstanceId: "claudeAgent" }),
    });
  };
  await expect(
    sendApi(ctx, routeOf("t3_thread_send"), {
      threadId: "thread",
      message: "Go on",
    }),
  ).rejects.toMatchObject({ code: "not_allowed" });
  expect(seen).toEqual(["t3_thread_read"]);
});

const threadWrites = api.calls.filter(
  ({ effect, inputs }) =>
    effect !== "read" && inputs.some(({ name }) => name === "threadId"),
);
test.each(threadWrites.map((route) => [route.name, route] as const))(
  "%s requires a worker thread below Full access and limits the MCP call",
  async (name, route) => {
    const { fake, ctx } = site();
    const field = route.inputs.find(({ name }) => name === "threadId");
    expect(field?.required).toBe(true);
    await expect(sendApi(ctx, route, {})).rejects.toMatchObject({
      code: "invalid_input",
    });
    const seen: [string | null, string | null][] = [];
    let runtimeMode = "full-access";
    fake.state.instead = (path, request) => {
      if (path !== "/mcp") return;
      seen.push([
        request.headers.get("mcp-name"),
        request.headers.get("t3-mode-limit"),
      ]);
      if (request.headers.get("mcp-name") === "t3_thread_read")
        return request.json().then(({ params }) => {
          expect(params.arguments.runLimit).toBeGreaterThan(0);
          return rpc({ thread: thread("thread", { runtimeMode }) });
        });
      return rpc({});
    };
    const input = { threadId: "thread" };
    await expect(sendApi(ctx, route, input)).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(seen.splice(0)).toEqual([["t3_thread_read", null]]);
    runtimeMode = "auto-accept-edits";
    await sendApi(ctx, route, input);
    expect(seen).toEqual([
      ["t3_thread_read", null],
      [name.slice("t3-code_api_".length), "auto-accept-edits/plan"],
    ]);
  },
);

test("merge back verifies and names both threads", async () => {
  const { fake, ctx } = site();
  let full: string | undefined;
  const limits: (string | null)[] = [];
  fake.state.instead = (path, request) => {
    if (path !== "/mcp") return;
    const name = request.headers.get("mcp-name");
    if (name === "t3_thread_transfer") {
      limits.push(request.headers.get("t3-mode-limit"));
      return rpc({ sequence: 1, targetThreadId: "newer" });
    }
    if (name === "t3_thread_read")
      return request.json().then(({ params }) => {
        const id = params.arguments.threadId;
        return rpc({
          thread: thread(id, {
            runtimeMode:
              id === full
                ? "full-access"
                : id === "older"
                  ? "auto"
                  : "approval-required",
            interactionMode: id === "older" ? "plan" : "default",
          }),
        });
      });
  };
  const { tool } = await found("t3_thread_transfer");
  const input = {
    action: "merge_back",
    threadId: "older",
    targetThreadId: "newer",
    confirm: true,
  };
  const shown = await tool.describe?.(input, ctx);
  expect(shown?.preview).toContain("Source\nThread: Worker older (older)");
  expect(shown?.preview).toContain("Target\nThread: Worker newer (newer)");
  for (const id of ["older", "newer"]) {
    full = id;
    await expect(tool.run(input, ctx)).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
  expect(limits).toEqual([]);
  full = undefined;
  await tool.run(input, ctx);
  expect(limits).toEqual(["auto/default"]);
});

test("an approval shows the worker, the whole question and then the answer", async () => {
  const { fake, ctx } = site();
  const question = {
    id: "example",
    header: "Choose the destination",
    question: "Which folder?\nMake sure the name is correct.",
    options: [
      {
        label: "Use Archive",
        description: "It's the archive used by the worker.",
        value: "archive",
        preview: "Keep both versions.",
      },
    ],
    multiSelect: false,
  };
  let requestId = "pending-question";
  let seen: unknown;
  fake.state.instead = (path, request) => {
    if (path !== "/mcp") return;
    switch (request.headers.get("mcp-name")) {
      case "t3_thread_read":
        return rpc({ thread: thread() });
      case "t3_pending_request":
        return request.json().then(({ params }) => {
          seen = params.arguments;
          return rpc({ requestId, questions: [question] });
        });
    }
  };
  const { tool } = await found("t3_pending_request");
  const input = {
    threadId: "thread",
    action: "respond",
    requestId,
    answers: '{"example":"archive"}',
    confirm: true,
  };
  const shown = await tool.describe?.(input, ctx);
  expect(shown?.preview).toContain(`Project: agent-tools (${PROJECT})`);
  expect(shown?.preview).toContain("Thread: Worker thread (thread)");
  expect(shown?.preview).toContain(`Model: Claude Opus 5.6 (${workerModel})`);
  const whole = JSON.stringify([question], null, 2);
  expect(shown?.preview).toContain(
    `${whole}\nProposed answer\n{\n  "example": "archive"`,
  );
  expect(seen).toEqual({ action: "read", threadId: "thread", requestId });
  requestId = "other-question";
  await expect(tool.describe?.(input, ctx)).rejects.toMatchObject({
    code: "not_allowed",
  });
});

test("approval names schedules and workflows, and refuses missing names", async () => {
  const { fake, ctx } = site();
  let matching = true;
  fake.state.instead = (path, request) => {
    if (path !== "/mcp") return;
    switch (request.headers.get("mcp-name")) {
      case "list_scheduled_tasks":
        return rpc({
          tasks: matching
            ? [{ scheduledTaskId: "task-id", title: "Daily review" }]
            : [],
        });
      case "t3_workflow":
        return rpc({
          run: {
            runId: matching ? "run-id" : "other",
            title: "Record changes",
          },
        });
      case "t3_thread_read":
        return rpc({
          thread: thread(),
          items: matching
            ? [
                {
                  type: "subagent",
                  visibility: "local",
                  sourceThreadId: "thread",
                  subagentId: "native-id",
                  title: "Check the logs",
                },
              ]
            : [],
        });
    }
  };
  const requests = [
    [
      "schedule_task",
      { scheduledTaskId: "task-id" },
      "Scheduled task: Daily review (task-id)",
    ],
    [
      "delete_scheduled_task",
      { scheduledTaskId: "task-id" },
      "Scheduled task: Daily review (task-id)",
    ],
    [
      "t3_workflow",
      { runId: "run-id", action: "cancel" },
      "Workflow: Record changes (run-id)",
    ],
    [
      "t3_workflow_stop",
      { threadId: "thread", subagentId: "native-id" },
      "Workflow: Check the logs (native-id)",
    ],
  ] as const;
  for (const [name, args, label] of requests) {
    const { tool } = await found(name);
    const input = { ...args, confirm: true };
    matching = true;
    expect((await tool.describe?.(input, ctx))?.preview).toContain(label);
    matching = false;
    await expect(tool.describe?.(input, ctx)).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
});

test("stop inputs and capability refresh cannot be sent", async () => {
  const { fake, ctx } = site();
  for (const key of ["reason", "clientRequestId", "runId"]) {
    await expect(
      sendApi(ctx, routeOf("t3_thread_interrupt"), {
        threadId: "thread",
        [key]: "value",
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  }
  await expect(
    sendApi(ctx, routeOf("orchestrator_capabilities"), {
      refresh: true,
    }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(fake.state.asked).toEqual([]);
});

test("T3 text and connection credentials are filtered before leaving the connector", async () => {
  const { fake, ctx, token } = site();
  fake.state.instead = (path) =>
    path === "/mcp"
      ? Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              text: `Text from a thread. https://example.test/approve?code=fake-code https://example.test/api/hooks/fake-signed-path ${token}`,
              code: "fake-pairing-code",
            },
          },
        })
      : undefined;
  const { tool } = await found("t3_thread_read");
  const raw = await tool.run({ threadId: "thread" }, ctx);
  const shown = JSON.stringify(raw);
  expect(shown).toContain("Text from a thread");
  expect(shown).not.toContain("fake-code");
  expect(shown).not.toContain("fake-signed-path");
  expect(shown).not.toContain("fake-pairing-code");
  expect(shown).not.toContain(token);
});

test("workflow hooks and starts are blocked, and a schedule can only be paused", async () => {
  const { fake, ctx } = site();
  const seen: { name: string; args: unknown }[] = [];
  fake.state.instead = (path, request) => {
    if (path !== "/mcp") return;
    return request
      .json()
      .then((rpc: { params: { name: string; arguments: unknown } }) => {
        seen.push({ name: rpc.params.name, args: rpc.params.arguments });
        return Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: { structuredContent: { done: true } },
        });
      });
  };
  const query = new URLSearchParams();
  const method = "PATCH";
  for (const action of ["hooks", "start", "resume", "signal"]) {
    await expect(
      api.send(
        {
          path: "/mcp/t3_workflow",
          method,
          query,
          body: JSON.stringify({ action }),
        },
        ctx,
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
  }
  expect(seen).toEqual([]);
  const { tool } = await found("schedule_task");
  await tool.run({ scheduledTaskId: "demo-task", confirm: true }, ctx);
  expect(seen).toEqual([
    {
      name: "schedule_task",
      args: { scheduledTaskId: "demo-task", enabled: false },
    },
  ]);
});
