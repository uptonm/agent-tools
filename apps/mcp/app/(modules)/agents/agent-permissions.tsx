"use client";

import { Button, SearchField } from "@agent-tools/design-kit";
import type { PartId } from "@agent-tools/internal";
import { type ReactNode, useRef, useState } from "react";
import type { Permissions } from "../../../access/permissions";
import { Choice } from "../../../design/choice";
import { SubmitButton } from "../../../design/submit-button";
import { accessFor, Posture } from "./access-summary";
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
} from "./permission-rows";
import styles from "./permission-rows.module.css";
import {
  ASK_MOST,
  apiGroupsPath,
  fieldOf,
  SETTINGS,
  toolMatches,
} from "./permission-words";

const apiFields = (agentId: string, item: PermissionItem, tool: string) => (
  <>
    <input type="hidden" name="agent" value={agentId} />
    <input type="hidden" name="service" value={item.service} />
    <input type="hidden" name="version" value={item.apiVersion} />
    <input type="hidden" name="upTo" value={item.apiVersion} />
    <input type="hidden" name="tool" value={tool} />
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
  resetApi: (tool) => (
    <form action={setApiPermission}>
      {apiFields(agentId, item, tool)}
      <input type="hidden" name="setting" value="reset" />
      <SubmitButton size="sm" variant="ghost">
        Reset
      </SubmitButton>
    </form>
  ),
  enableNew: (tools) => (
    <form action={choose}>
      <input type="hidden" name="id" value={agentId} />
      {tools.map(({ tool, setting }) => (
        <input
          key={tool}
          type="hidden"
          name={fieldOf({ tool })}
          value={setting}
        />
      ))}
      <SubmitButton size="sm" variant="secondary">
        {tools.every(({ setting }) => setting === "off")
          ? `Keep these ${tools.length} off`
          : `Turn on these ${tools.length}`}
      </SubmitButton>
    </form>
  ),
  buttonFor: ({ tools, setting = "", label }) => (
    <form action={choose}>
      <input type="hidden" name="id" value={agentId} />
      {tools.map((tool) => (
        <input
          key={tool}
          type="hidden"
          name={fieldOf({ tool })}
          value={setting}
        />
      ))}
      <SubmitButton size="sm" variant={setting ? "secondary" : "ghost"}>
        {label}
      </SubmitButton>
    </form>
  ),
});

const whyNew = ({ id }: PermissionItem, { columns }: Permissions) =>
  columns.has(id) ? undefined : "Off until you turn it on";

const TOOLS_PER_SEARCH_PAGE = 60;
const numbers = new Intl.NumberFormat("en");

/** What an agent that's in may do, on its own page. */
export function AgentPermissions({
  agentId,
  permissions,
  items,
  open,
  chosen,
  query = "",
  catalogPage = 1,
}: {
  agentId: string;
  permissions: Permissions;
  items: readonly PermissionItem[];
  /** The row that's open from the start. */
  open?: PartId | undefined;
  /** The tool in it that a link leads to. */
  chosen?: string | undefined;
  query?: string | undefined;
  catalogPage?: number;
}) {
  const [selected, setSelected] = useState(open);
  const [wanted, setWanted] = useState(query);
  const [page, setPage] = useState(0);
  const [collapsed, setCollapsed] = useState<ReadonlySet<PartId>>(new Set());
  const search = useRef<HTMLDivElement>(null);
  const words = wanted.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  let total = 0;
  const first = page * TOOLS_PER_SEARCH_PAGE;
  const matches = searching
    ? items.flatMap((item) => {
        const found = item.tools.filter((tool) =>
          toolMatches(item, tool, words),
        );
        const from = Math.max(0, first - total);
        const to = Math.max(0, first + TOOLS_PER_SEARCH_PAGE - total);
        total += found.length;
        const shown = found.slice(from, to);
        return shown.length ? [{ item, shown }] : [];
      })
    : [];
  const paged = total > TOOLS_PER_SEARCH_PAGE;
  const changePage = (next: number) => {
    setPage(next);
    search.current?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <div className={styles.permissionSearch} ref={search}>
        <SearchField
          aria-label="Search tool permissions"
          placeholder="Find a tool or service"
          value={wanted}
          onChange={(value) => {
            setWanted(value);
            setPage(0);
            setCollapsed(new Set());
          }}
        />
        {searching && (
          <p className={styles.note} role="status">
            {total === 0
              ? "No matching tools"
              : `${paged ? `${numbers.format(first + 1)}–${numbers.format(Math.min(total, first + TOOLS_PER_SEARCH_PAGE))} of ` : ""}${numbers.format(total)} ${total === 1 ? "tool" : "tools"}`}
          </p>
        )}
      </div>
      {(!searching || matches.length > 0) && (
        <PermissionRows
          items={searching ? matches.map(({ item }) => item) : items}
          roster
        >
          {(item) => (
            <PermissionRow
              key={item.id}
              item={item}
              permissions={permissions}
              controls={controlsOf(agentId, item)}
              whyNew={
                !item.apiUnavailable && isOff(item, permissions)
                  ? whyNew(item, permissions)
                  : undefined
              }
              startsOpen={item.id === open}
              roster={{
                open: searching
                  ? !collapsed.has(item.id)
                  : selected === item.id,
                toggle: () => {
                  if (!searching) {
                    setSelected(selected === item.id ? undefined : item.id);
                    return;
                  }
                  const next = new Set(collapsed);
                  if (!next.delete(item.id)) next.add(item.id);
                  setCollapsed(next);
                },
                posture: (
                  <Posture
                    counts={accessFor(item, permissions).posture}
                    compact
                  />
                ),
                results: matches.find((result) => result.item === item)?.shown,
                catalogPage: item.id === open ? catalogPage : 1,
                groupSettings:
                  item.apiVersion === undefined
                    ? undefined
                    : apiGroupsPath(agentId, item.service),
              }}
              chosen={chosen}
              hrefToOpen={`?open=${encodeURIComponent(item.id)}`}
            />
          )}
        </PermissionRows>
      )}
      {paged && (
        <nav className={styles.permissionPages} aria-label="Tool results pages">
          <Button
            variant="secondary"
            size="sm"
            disabled={!page}
            onClick={() => changePage(page - 1)}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={first + TOOLS_PER_SEARCH_PAGE >= total}
            onClick={() => changePage(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </>
  );
}

/** What each agent may do with one connector, on the connector's page. Google has three rows for each, below its name. */
export const ConnectorPermissions = ({
  items,
  agents,
}: {
  items: readonly PermissionItem[];
  agents: readonly {
    id: string;
    permissions: Permissions;
    lead: ReactNode;
    title: ReactNode;
  }[];
}) => (
  <PermissionList>
    {agents.map(({ id, permissions, lead, title }) => (
      <PermissionGroup key={id} title={items.length > 1 && title}>
        {items.map((item) => (
          <PermissionRow
            key={item.id}
            item={item}
            permissions={permissions}
            controls={controlsOf(id, item)}
            whyNew={whyNew(item, permissions)}
            {...(items.length === 1 && { lead, title })}
          />
        ))}
      </PermissionGroup>
    ))}
  </PermissionList>
);
