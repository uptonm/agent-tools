import type {
  Connector,
  ConnectorInspection,
  ToolResult,
} from "@agent-tools/internal";
import { cache } from "react";
import { toolContext } from "../../../calls/tool-context";
import { attempt } from "../../../server/attempt";
import { check } from "./check";
import { readUsage } from "./usage";

export type Inspection = {
  result: ToolResult;
  permissions?: ConnectorInspection;
};

export const inspect = cache(
  async (connector: Connector, userId: string): Promise<Inspection> => {
    if (!connector.inspect) return { result: await check(connector, userId) };
    const usageOf = await readUsage(userId);
    const { enabledApiTools } = await usageOf(connector);
    try {
      const permissions = await connector.inspect(
        toolContext(userId, connector),
        enabledApiTools,
      );
      return { result: { ok: true, output: permissions.facts }, permissions };
    } catch (error) {
      return {
        result: await attempt(async () => {
          throw error;
        }),
      };
    }
  },
);

export const missingGrants = ({ permissions }: Inspection) =>
  permissions?.grants.filter(({ granted }) => !granted) ?? [];
