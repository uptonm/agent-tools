import type {
  Connector,
  ConnectorInspection,
  GitHubCredential,
  ToolResult,
} from "@agent-tools/internal";
import { cache } from "react";
import { checkConnector } from "../calls/check-connector";
import { notificationsCredential } from "../calls/github-credentials";
import { toolContext } from "../calls/tool-context";
import { attempt } from "../server/attempt";
import { readUsage } from "./usage";

export type Inspection = {
  result: ToolResult;
  permissions?: ConnectorInspection;
  notifications?: GitHubCredential;
};

export const inspect = cache(
  async (connector: Connector, userId: string): Promise<Inspection> => {
    const notifications =
      connector.service === "github"
        ? await notificationsCredential(userId)
        : undefined;
    const route = notifications ? { notifications } : {};
    if (!connector.inspect)
      return { result: await checkConnector(connector, userId), ...route };
    const usageOf = await readUsage(userId);
    const { enabledApiTools } = await usageOf(connector);
    try {
      const permissions = await connector.inspect(
        toolContext(userId, connector),
        enabledApiTools,
      );
      return {
        result: { ok: true, output: permissions.facts },
        permissions,
        ...route,
      };
    } catch (error) {
      return {
        ...route,
        result: await attempt(async () => {
          throw error;
        }),
      };
    }
  },
);

export const missingGrants = ({ permissions }: Inspection) =>
  permissions?.grants.filter(({ granted }) => !granted) ?? [];

export const hasPartialAvailability = ({ result, notifications }: Inspection) =>
  result.ok && notifications !== undefined && notifications.state === "blocked";
