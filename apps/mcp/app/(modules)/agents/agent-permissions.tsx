"use client";

import type { PartId } from "@agent-tools/internal";
import { type ReactNode, useState } from "react";
import type { Permissions } from "../../../access/permissions";
import { Choice } from "../../../design/choice";
import { SubmitButton } from "../../../design/submit-button";
import { type Access, accessFor, ServicePosture } from "./access-summary";
import { choose } from "./actions";
import {
  type Controls,
  PermissionGroup,
  type PermissionItem,
  PermissionList,
  PermissionRow,
  PermissionRows,
} from "./permission-rows";
import { ASK_MOST, fieldOf, SETTINGS } from "./permission-words";

/** Every press is sent by itself, and counts from the agent's next call. */
const controlsOf = (agentId: string): Controls => ({
  switchFor: ({ place, label, chosen, mostIs }) => (
    <form action={choose}>
      <input type="hidden" name="id" value={agentId} />
      <Choice
        name={fieldOf(place)}
        label={label}
        options={mostIs === "ask" ? ASK_MOST : SETTINGS}
        chosen={chosen}
      />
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

/** What an agent that's in may do, on its own page. */
export function AgentPermissions({
  agentId,
  permissions,
  items,
  open,
  chosen,
  api = {},
}: {
  agentId: string;
  permissions: Permissions;
  items: readonly PermissionItem[];
  /** The row that's open from the start. */
  open?: PartId | undefined;
  /** The tool in it that a link leads to. */
  chosen?: string | undefined;
  api?: Partial<Record<PartId, Access>>;
}) {
  const controls = controlsOf(agentId);
  const [selected, setSelected] = useState(open);
  return (
    <PermissionRows items={items} roster>
      {(item) => (
        <PermissionRow
          key={item.id}
          item={item}
          permissions={permissions}
          controls={controls}
          whyNew={whyNew(item, permissions)}
          roster={{
            open: selected === item.id,
            toggle: () =>
              setSelected(selected === item.id ? undefined : item.id),
            posture: (
              <ServicePosture
                access={accessFor(item, permissions, api[item.id])}
              />
            ),
            href:
              selected === item.id
                ? "?open="
                : `?open=${encodeURIComponent(item.id)}`,
          }}
          chosen={chosen}
        />
      )}
    </PermissionRows>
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
            controls={controlsOf(id)}
            whyNew={whyNew(item, permissions)}
            {...(items.length === 1 && { lead, title })}
          />
        ))}
      </PermissionGroup>
    ))}
  </PermissionList>
);
