"use client";

import {
  Badge,
  Card,
  Icon,
  SearchField,
  TextLink,
} from "@agent-tools/design-kit";
import type {
  Column,
  Connector,
  OwnPart,
  Part,
  Service,
  Setting,
} from "@agent-tools/internal";
import { type ReactNode, useId, useState } from "react";
import {
  OFF,
  type Permissions,
  type Place,
  settingOf,
} from "../../../access/permissions";
import { useIsPhone } from "../../../design/use-is-phone";
import { GROUPS } from "../../../services/groups";
import { ServiceTile } from "../../../services/service-tile";
import { customIn, isOff } from "./differences";
import styles from "./permission-rows.module.css";
import { COLUMNS, columnsWith, SETTINGS, turnOff } from "./permission-words";

export interface ToolItem {
  readonly name: string;
  readonly startsOff?: true | undefined;
  readonly mostIs?: "ask" | undefined;
  /** Its name as a person says it. */
  readonly title: string;
  readonly column: Column;
  /** Why to be careful with it, in a few words. */
  readonly careful: string | undefined;
}

/** The parts of Agent Tools itself, such as its tasks. They come before the connectors. */
const OWN_GROUP = "own";

/** What has two columns of its own, as the page shows it. */
export interface PermissionItem extends Pick<Part, "id" | "label"> {
  readonly service: Service | OwnPart;
  readonly group: Connector["group"] | typeof OWN_GROUP;
  /** One of the kit's icons, for a part of Agent Tools itself. A service has its logo. */
  readonly icon?: string | undefined;
  /** What to know about it before choosing. */
  readonly notes: readonly string[];
  readonly isAvailable?: boolean;
  readonly machineOnly?: boolean;
  readonly tools: readonly ToolItem[];
  readonly api?: {
    readonly href: string;
    readonly tools: number;
    readonly groups: number;
    readonly on: number;
    readonly pending: number;
  };
}

/** How a page sets something: at once, or together with the rest of a form. */
export interface Controls {
  /** Off, Ask and Allow. */
  readonly switchFor: (what: {
    place: Place;
    label: string;
    chosen: Setting;
    mostIs?: "ask" | undefined;
  }) => ReactNode;
  readonly enableNew: (
    tools: readonly { tool: string; setting: Setting }[],
  ) => ReactNode;
  /** A button that sets all of these tools. Without a setting, they follow their column again. */
  readonly buttonFor: (what: {
    tools: readonly string[];
    setting?: Setting;
    label: string;
  }) => ReactNode;
}

/** With more tools than this, a list has a field to find one. */
const MANY = 12;

/** What each setting means. */
export const Legend = () => (
  <dl className={styles.legend}>
    {SETTINGS.map(({ value, label, about }) => (
      <div key={value}>
        <dt>{label}</dt> <dd>{about}</dd>
      </div>
    ))}
  </dl>
);

/** The names of the two columns. They stay in sight while the rows below them scroll. */
const ColumnNames = () => (
  <div className={styles.names} aria-hidden>
    <div>
      {COLUMNS.map(({ column, label }) => (
        <span key={column}>{label}</span>
      ))}
    </div>
  </div>
);

/** Around the rows. */
export const PermissionList = ({
  children,
  roster,
}: {
  children: ReactNode;
  roster?: boolean;
}) => (
  <div className={styles.list}>
    {!roster && <ColumnNames />}
    {children}
  </div>
);

/** Some rows, and what they have in common. */
export const PermissionGroup = ({
  title,
  children,
}: {
  title?: ReactNode;
  children: ReactNode;
}) => (
  <section className={styles.group}>
    {title && <h3>{title}</h3>}
    {children}
  </section>
);

/** Everything with tools, one row each, below the kind of thing it is. */
export const PermissionRows = ({
  items,
  roster,
  children: rowFor,
}: {
  items: readonly PermissionItem[];
  roster?: boolean;
  children: (item: PermissionItem) => ReactNode;
}) => (
  <Card flush>
    <PermissionList roster={roster === true}>
      {[
        ...(roster ? [[undefined, undefined]] : []),
        [OWN_GROUP, "Agent Tools"],
        ...Object.entries(GROUPS),
      ]
        .map(([group, title]) => ({
          title,
          members: items.filter((item) =>
            roster && item.isAvailable === true
              ? group === undefined
              : item.group === group,
          ),
        }))
        .filter(({ members }) => members.length > 0)
        .map(({ title, members }) => (
          <PermissionGroup key={title ?? "connected"} title={title}>
            {members.map(rowFor)}
          </PermissionGroup>
        ))}
    </PermissionList>
  </Card>
);

export function PermissionRow({
  item,
  permissions,
  controls,
  lead,
  title,
  whyNew,
  changed,
  startsOpen = false,
  chosen,
  roster,
}: {
  item: PermissionItem;
  permissions: Permissions;
  controls: Controls;
  /** Instead of the connector's own, on a page about one connector. */
  lead?: ReactNode;
  title?: ReactNode;
  /** Why it's off, for one that came later than the rest. */
  whyNew?: string | undefined;
  /** What it was, or would be, without the owner's change. */
  changed?: string | undefined;
  startsOpen?: boolean;
  /** The tool that a link leads to, in a row that starts open. */
  chosen?: string | undefined;
  roster?: {
    open: boolean;
    toggle: () => void;
    posture: ReactNode;
    /** The same disclosure works as a link when scripts are unavailable. */
    href: string;
  };
}) {
  const { id, service, icon, label, notes, tools, api } = item;
  const listId = useId();
  const [localOpen, setLocalOpen] = useState(startsOpen);
  const isOpen = roster?.open ?? localOpen;
  const toggle = roster?.toggle ?? (() => setLocalOpen(!isOpen));
  const columns = permissions.columns.get(id) ?? OFF;
  const { custom, stillOn } = customIn(item, permissions);
  const others = custom.length - stillOn.length;
  const shown = columnsWith(tools);
  const newTools = tools.filter(
    ({ name, startsOff }) => startsOff && !permissions.tools.has(name),
  );
  const about = [...(whyNew ? [whyNew] : []), ...notes].join(". ");
  const arrow = {
    className: `ls-reset ${styles.arrow}`,
    "aria-expanded": isOpen,
    "aria-controls": listId,
    "aria-label": `The ${tools.length} tools of ${label}`,
    children: <Icon name="chevron-down" size={16} />,
  };
  const summary = (
    <>
      {lead ?? (
        <ServiceTile
          service={service}
          icon={icon}
          part={roster ? id : undefined}
          size={24}
        />
      )}
      <div className={styles.about}>
        <div className={styles.name}>
          {title ?? label}
          {whyNew && <Badge tone="info">New</Badge>}
        </div>
        {api && api.on > 0 && (
          <Badge tone="info">
            API: {api.on} {api.on === 1 ? "group" : "groups"}{" "}
            {columns.reads === "off" && columns.writes === "off"
              ? "still on"
              : "on"}
          </Badge>
        )}
        {api && api.pending > 0 && (
          <Badge tone="warning">{api.pending} new, off</Badge>
        )}
        {newTools.length > 0 && (
          <Badge tone="warning">{newTools.length} new, off</Badge>
        )}
        {stillOn.length > 0 && (
          <Badge tone="warning">{`${stillOn.length} still on`}</Badge>
        )}
        {others > 0 && (
          <span className={styles.custom}>{`${others} custom`}</span>
        )}
        {(changed || about) && (
          <span className={styles.note}>
            {changed && <b>{changed}</b>} {about}
          </span>
        )}
      </div>
    </>
  );
  const switches = (
    <div className={styles.switches}>
      {/* One without a switch keeps its place, so the others stay below their name. */}
      {COLUMNS.map((each) => (
        <div
          key={each.column}
          className={`${styles.switch} ${styles[each.column]}`}
        >
          {roster && shown.includes(each) && (
            <span className={styles.note}>{each.label}</span>
          )}
          {shown.includes(each) &&
            controls.switchFor({
              place: { part: id, column: each.column },
              label: `${each.label} of ${label}`,
              chosen: columns[each.column],
            })}
        </div>
      ))}
    </div>
  );
  return (
    <div
      className={`${!api?.on && isOff(item, permissions) ? styles.off : ""} ${isOpen ? styles.open : ""}`}
      data-permission-part={id}
    >
      {roster ? (
        <a
          href={roster.href}
          className={styles.serviceRow}
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          onClick={(event) => {
            if (
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            const row = event.currentTarget;
            toggle();
            requestAnimationFrame(() =>
              row.scrollIntoView({ block: "nearest" }),
            );
          }}
        >
          <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={14} />
          {summary}
          {roster.posture}
        </a>
      ) : (
        <div className={styles.line}>
          {summary}
          {switches}
          <button {...arrow} type="button" onClick={toggle} />
        </div>
      )}
      {isOpen && (
        <div id={listId} className={roster ? styles.serviceTools : undefined}>
          {roster && switches}
          {newTools.length > 0 &&
            controls.enableNew(
              newTools.map(({ name, column }) => ({
                tool: name,
                setting: columns[column],
              })),
            )}
          <Tools {...{ item, permissions, controls, chosen }} />
          {api && (
            <div className={styles.tools}>
              <TextLink href={api.href}>
                From the API: {api.tools} more in {api.groups}{" "}
                {api.groups === 1 ? "group" : "groups"}.
                {api.on === 0 ? " All off." : ""}
              </TextLink>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Every tool of a connector, each with a setting of its own. */
function Tools({
  item,
  permissions,
  controls,
  chosen,
}: {
  item: PermissionItem;
  permissions: Permissions;
  controls: Controls;
  /** The tool that a link leads to. */
  chosen?: string | undefined;
}) {
  const { id, label, tools } = item;
  const [wanted, setWanted] = useState("");
  const isPhone = useIsPhone();
  const { custom, stillOn } = customIn(item, permissions);
  const words = wanted.trim().toLowerCase();
  const found = tools.filter(({ title, careful = "" }) =>
    `${title} ${careful}`.toLowerCase().includes(words),
  );
  const isSet = (column: Column, ...settings: Setting[]) =>
    tools.some(
      (tool) =>
        tool.column === column &&
        settings.includes(settingOf(permissions, id, column, tool)),
    );
  const isKeptOut =
    isSet("writes", "ask", "allow") &&
    tools.some(
      (tool) =>
        tool.column === "reads" &&
        (!tool.startsOff || permissions.tools.has(tool.name)) &&
        settingOf(permissions, id, "reads", tool) !== "allow",
    );
  return (
    <div className={styles.tools}>
      {isKeptOut && (
        <p className={styles.hint}>
          It only hears whether a write worked, and nothing else about it,
          because not every read is on Allow.
        </p>
      )}
      {(tools.length > MANY || custom.length > 1 || stillOn.length > 0) && (
        <div className={styles.bar}>
          {tools.length > MANY && (
            <SearchField
              value={wanted}
              onChange={setWanted}
              placeholder={`Find one of ${tools.length} tools`}
            />
          )}
          {stillOn.length > 0
            ? controls.buttonFor({
                tools: stillOn,
                setting: "off",
                label: turnOff(stillOn.length),
              })
            : custom.length > 1 &&
              controls.buttonFor({ tools: custom, label: "Reset all" })}
        </div>
      )}
      {found.length === 0 && (
        <p className={styles.nothing}>No tool of {label} is called that.</p>
      )}
      <div className={styles.columns}>
        {COLUMNS.map(({ column, label: title }) => {
          const members = found.filter((tool) => tool.column === column);
          if (members.length === 0) return null;
          // On a phone they're above the writes, and those are what somebody looks for.
          const isInTheWay =
            column === "reads" &&
            isPhone &&
            members.length > MANY &&
            words === "" &&
            !members.some(({ name }) => name === chosen);
          return (
            <ToolsOfColumn
              key={`${column} ${isInTheWay}`}
              column={column}
              title={title}
              many={members.length}
              isFolded={isInTheWay}
            >
              {members.map((tool) => (
                <ToolRow
                  key={tool.name}
                  {...{ tool, controls }}
                  setting={settingOf(permissions, id, column, tool)}
                  isCustom={permissions.tools.has(tool.name)}
                  isChosen={tool.name === chosen}
                />
              ))}
            </ToolsOfColumn>
          );
        })}
      </div>
    </div>
  );
}

function ToolsOfColumn({
  column,
  title,
  many,
  isFolded,
  children,
}: {
  column: Column;
  title: string;
  many: number;
  /** Whether only its title shows at first. */
  isFolded: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(!isFolded);
  const heading = (
    <>
      {title} <span>{many}</span>
    </>
  );
  return (
    <section data-column={column}>
      <h4>
        {isFolded ? (
          <button
            type="button"
            className={`ls-reset ${styles.fold} ${isOpen ? styles.isOpen : ""}`}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {heading}
            <Icon name="chevron-down" size={14} />
          </button>
        ) : (
          heading
        )}
      </h4>
      {isOpen && children}
    </section>
  );
}

const ToolRow = ({
  tool: { name, title, careful, mostIs },
  setting,
  isCustom,
  isChosen,
  controls: { switchFor, buttonFor },
}: {
  tool: ToolItem;
  setting: Setting;
  /** Whether it has a setting of its own, so its column doesn't count. */
  isCustom: boolean;
  isChosen: boolean;
  controls: Controls;
}) => (
  <div
    id={isChosen ? name : undefined}
    className={`${styles.tool} ${isChosen ? styles.isChosen : ""}`}
  >
    <div className={styles.about}>
      <span>{title}</span>
      {careful && <span className={styles.careful}>{careful}</span>}
      {isCustom && (
        <span className={styles.custom}>
          Custom {buttonFor({ tools: [name], label: "Reset" })}
        </span>
      )}
    </div>
    {switchFor({
      place: { tool: name },
      label: title,
      chosen: setting,
      mostIs,
    })}
  </div>
);
