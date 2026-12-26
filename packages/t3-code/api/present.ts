import { hideApiText } from "@agent-tools/api-tools/answer";
import { requestOf } from "@agent-tools/api-tools/request";
import type { Tool } from "@agent-tools/internal";
import type { ApiCall, ApiConnector } from "@agent-tools/internal/api";
import { connectForApi } from "../connect";
import { checksThread, toolName } from "./config";
import { approvalPreview, describesWork } from "./preview";
import { hideSignedUrls } from "./secrets";
import { argumentsOf } from "./send";
import { workerTarget } from "./target";

export function present(api: ApiConnector, call: ApiCall, tool: Tool): Tool {
  const details = tool.apiDetails;
  if (!details) return tool;
  const name = toolName(call);
  const hasPreview =
    name === "t3_thread_launch" || checksThread(call) || describesWork(name);
  const requestText = (input: unknown) => {
    const [, ...body] = details.requestOf(input).split("\n");
    return [`MCP tools/call · ${name}`, ...body].join("\n");
  };
  return {
    ...tool,
    apiDetails: { ...details, requestOf: requestText },
    ...(hasPreview && {
      hasPreview: true,
      async describe(raw, context) {
        tool.check(raw);
        const { input } = argumentsOf(requestOf(api, call, tool.clean(raw)));
        const { client, secrets } = await connectForApi(context);
        const workers = await workerTarget(client, call, input);
        const preview = await approvalPreview(client, name, input, workers);
        return {
          action: call.title,
          preview: hideApiText(hideSignedUrls(preview), {
            values: secrets,
            marks: new Set(),
          }),
        };
      },
    }),
  };
}
