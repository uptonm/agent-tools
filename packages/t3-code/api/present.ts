import type { ApiConnector } from "@agent-tools/internal/api";
import { connectForApi } from "../connect";
import { checksThread, toolName } from "./config";
import { approvalPreview, describesWork } from "./preview";
import { hideSignedUrls } from "./secrets";
import { argumentsOf } from "./send";
import { workerTarget } from "./target";

export const present: NonNullable<ApiConnector["present"]> = (
  call,
  tool,
  help,
) => {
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
        const { input } = argumentsOf(help.requestOf(tool.clean(raw)));
        const { client, secrets } = await connectForApi(context);
        const workers = await workerTarget(client, call, input);
        const preview = await approvalPreview(client, name, input, workers);
        return {
          action: call.title,
          preview: help.hideText(hideSignedUrls(preview), secrets),
        };
      },
    }),
  };
};
