import { apiTool } from "@agent-tools/api-tools";
import type { Connector, Tool } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import type { AnyToolbox } from "../toolboxes";
import { apiServiceOf } from "./machine-tools";
import type { Permissions } from "./permissions";

export interface LoadedApi {
  readonly api: ApiConnector;
  readonly tools: readonly Tool[];
  readonly byName: ReadonlyMap<string, Tool>;
  readonly toolbox: Connector & { readonly apiTools: readonly Tool[] };
}

const loaded = new WeakMap<Connector, Promise<LoadedApi>>();

export function loadApi(connector: Connector): Promise<LoadedApi> | undefined {
  if (!connector.api) return undefined;
  let pending = loaded.get(connector);
  if (!pending) {
    pending = connector.api().then(
      ({ api }) => {
        const tools = api.calls.map((call) => {
          const tool = apiTool(api, connector.label, call);
          return api.present?.(call, tool) ?? tool;
        });
        return {
          api,
          tools,
          byName: new Map(tools.map((tool) => [tool.name, tool])),
          toolbox: { ...connector, apiTools: tools },
        };
      },
      (error) => {
        loaded.delete(connector);
        throw error;
      },
    );
    loaded.set(connector, pending);
  }
  return pending;
}

export function apiNamed(boxes: readonly AnyToolbox[], name: string) {
  const service = apiServiceOf(name);
  const box = service && boxes.find((box) => box.service === service);
  return box && "runsOn" in box ? loadApi(box) : undefined;
}

/** Skip a connector before loading it when no setting could give the agent a call. */
export function hasApiSetting(
  service: string,
  { groups, toolVersions, tools }: Permissions,
) {
  return (
    [...(groups ?? [])].some(
      ([name, { reads, writes }]) =>
        name.startsWith(`${service}/`) && (reads !== "off" || writes !== "off"),
    ) ||
    [...(toolVersions?.keys() ?? [])].some(
      (name) => apiServiceOf(name) === service && tools.get(name) !== "off",
    )
  );
}
