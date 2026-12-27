"use client";

import type { PartId } from "@agent-tools/internal";
import { type ReactNode, useState } from "react";
import { type Permissions, settingOf } from "../../../access/permissions";
import { Choice } from "../../../design/choice";
import { SubmitButton } from "../../../design/submit-button";
import { DirectorySearch, useDirectorySearch } from "../directory-search";

import { choose } from "./actions";
import { setApiPermission } from "./api-tools/action";
import { isOff } from "./differences";
import {
  type Controls,
  PermissionGroup,
  type PermissionItem,
  PermissionList,
  PermissionRow,
  PermissionRows,
  type RosterTools,
} from "./permission-rows";
import styles from "./permission-rows.module.css";
import { ASK_MOST, fieldOf, SETTINGS, toolMatches } from "./permission-words";

const apiFields = (agentId: string, item: PermissionItem, tool?: string) => (
  <>
    <input type="hidden" name="agent" value={agentId} />
    <input type="hidden" name="service" value={item.service} />
    <input type="hidden" name="version" value={item.apiVersion} />
    <input type="hidden" name="upTo" value={item.apiVersion} />
    {tool && <input type="hidden" name="tool" value={tool} />}
  </>
);

/** Every press is sent by itself, and counts from the agent's next call. */
const controlsOf = (agentId: string, item: PermissionItem): Controls => ({
  switchFor: ({ place, label, chosen, mostIs }) => {
    const apiTool = "tool" in place && place.since !== undefined && place.tool;
    return (
      <form action={apiTool ? setApiPermission : choose}>
        {apiTool ? (
          apiFields(agentId, item, apiTool)
        ) : (
          <input type="hidden" name="id" value={agentId} />
        )}
        <Choice
          name={apiTool ? "setting" : fieldOf(place)}
          label={label}
          options={mostIs === "ask" ? ASK_MOST : SETTINGS}
          chosen={chosen}
        />
      </form>
    );
  },
  resetTool: (tool, api) => (
    <form action={api ? setApiPermission : choose}>
      {api ? (
        <>
          {apiFields(agentId, item, tool)}
          <input type="hidden" name="setting" value="reset" />
        </>
      ) : (
        <>
          <input type="hidden" name="id" value={agentId} />
          <input type="hidden" name={fieldOf({ tool })} value="" />
        </>
      )}
      <SubmitButton size="sm" variant="ghost">
        Reset
      </SubmitButton>
    </form>
  ),
});

const whyNew = ({ id }: PermissionItem, { columns }: Permissions) =>
  columns.has(id) ? undefined : "Off until you turn it on";

export function SavedPermissionRow({
  agentId,
  item,
  permissions,
  lead,
  title,
  open,
  toggle,
  results,
  startsOpen,
  chosen,
}: {
  agentId: string;
  item: PermissionItem;
  permissions: Permissions;
  lead?: ReactNode;
  title?: ReactNode;
  startsOpen?: boolean;
  chosen?: string | undefined;
} & RosterTools) {
  const ref = toggle ? item.id : `${agentId}:${item.id}`;
  return (
    <PermissionRow
      {...{ item, permissions, lead, title, chosen }}
      controls={controlsOf(agentId, item)}
      whyNew={
        !item.apiUnavailable && isOff(item, permissions)
          ? whyNew(item, permissions)
          : undefined
      }
      roster={{
        open,
        toggle,
        results,
        hasGlobalSearch: Boolean(toggle),
      }}
      startsOpen={startsOpen}
      hrefToOpen={`?open=${encodeURIComponent(ref)}`}
    />
  );
}

const numbers = new Intl.NumberFormat("en");

/** What an agent that's in may do, on its own page. */
export function AgentPermissions({
  agentId,
  permissions,
  items,
  open,
  chosen,
  query = "",
}: {
  agentId: string;
  permissions: Permissions;
  items: readonly PermissionItem[];
  /** The row that's open from the start. */
  open?: PartId | undefined;
  /** The tool in it that a link leads to. */
  chosen?: string | undefined;
  query?: string | undefined;
}) {
  const [selected, setSelected] = useState(open);
  const search = useDirectorySearch(
    "tool",
    {
      service: {
        label: "Service",
        choices: Object.fromEntries(items.map(({ id, label }) => [id, label])),
        single: true,
      },
      column: {
        label: "Column",
        choices: { reads: "Reads", writes: "Writes" },
        single: true,
      },
      access: {
        label: "Permission",
        choices: Object.fromEntries(
          SETTINGS.map(({ value, label }) => [value, label]),
        ),
        single: true,
      },
      group: { label: "Group" },
    },
    new URLSearchParams({ q: query }).toString(),
  );
  const [folds, setFolds] = useState<{ query: string; ids: Set<PartId> }>();
  const key = JSON.stringify(search.chips);
  const toggled = folds?.query === key ? folds.ids : new Set<PartId>();
  const searching = search.active;
  const onlyServices =
    searching && search.chips.every(({ field }) => field === "service");
  // A column or permission filter alone can match the whole catalog. Keep
  // those services folded until selected, but reveal specific search hits.
  const revealMatches =
    search.words.length > 0 ||
    search.chips.some(
      ({ field, exclude }) =>
        !exclude && (field === "group" || field === "service"),
    );
  const matches = new Map<PermissionItem, PermissionItem["tools"]>();
  let total = 0;
  if (searching) {
    for (const item of items) {
      const found = item.tools.filter(
        (tool) =>
          (!search.words.length || toolMatches(item, tool, search.words)) &&
          search.matchesFields({
            service: item.id,
            column: tool.column,
            access: settingOf(permissions, item.id, tool.column, tool),
            group: tool.groupLabel ?? "Standard tools",
          }),
      );
      if (found.length) matches.set(item, found);
      total += found.length;
    }
  }

  return (
    <>
      <div className={styles.permissionSearch}>
        <DirectorySearch search={search} placeholder="Find a tool or service" />
        {searching && !onlyServices && (
          <p className={styles.note} role="status">
            {total === 0
              ? "No matching tools"
              : `${numbers.format(total)} ${total === 1 ? "tool" : "tools"}`}
          </p>
        )}
      </div>
      {(!searching || matches.size > 0) && (
        <PermissionRows items={searching ? [...matches.keys()] : items} roster>
          {(item) => (
            <SavedPermissionRow
              key={item.id}
              {...{ agentId, item, permissions, chosen }}
              open={
                searching
                  ? revealMatches !== toggled.has(item.id)
                  : selected === item.id
              }
              toggle={() => {
                if (!searching) {
                  setSelected(selected === item.id ? undefined : item.id);
                  return;
                }
                const next = new Set(toggled);
                if (!next.delete(item.id)) next.add(item.id);
                setFolds({ query: key, ids: next });
              }}
              results={onlyServices ? undefined : matches.get(item)}
            />
          )}
        </PermissionRows>
      )}
    </>
  );
}

/** What each agent may do with one connector, on the connector's page. Google has three rows for each, below its name. */
export const ConnectorPermissions = ({
  items,
  agents,
  open,
}: {
  open?: string;
  items: readonly PermissionItem[];
  agents: readonly {
    id: string;
    permissions: Permissions;
    lead: ReactNode;
    title: ReactNode;
  }[];
}) => {
  return (
    <PermissionList roster>
      {agents.map(({ id, permissions, lead, title }) => (
        <PermissionGroup key={id} title={items.length > 1 && title}>
          {items.map((item) => (
            <SavedPermissionRow
              key={item.id}
              item={item}
              permissions={permissions}
              agentId={id}
              startsOpen={open === `${id}:${item.id}`}
              {...(items.length === 1 && { lead, title })}
            />
          ))}
        </PermissionGroup>
      ))}
    </PermissionList>
  );
};
