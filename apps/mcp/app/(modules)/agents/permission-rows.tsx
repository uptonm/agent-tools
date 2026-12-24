"use client";

import { Badge, Card, Icon, SearchField } from "@agent-tools/design-kit";
import type { Column, Connector, Part, Setting } from "@agent-tools/internal";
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
import styles from "./permission-rows.module.css";
import { byThemselves, COLUMNS, SETTINGS } from "./permission-words";

export interface ToolItem {
  readonly name: string;
  /** Its name as a person says it. */
  readonly title: string;
  readonly column: Column;
  /** Why to be careful with it, in a few words. */
  readonly careful: string | undefined;
}

/** What has two columns of its own, as the page shows it. */
export interface PermissionItem
  extends Pick<Part, "id" | "label">,
    Pick<Connector, "service" | "group"> {
  /** What to know about it before choosing. */
  readonly notes: readonly string[];
  readonly tools: readonly ToolItem[];
}

/** How a page sets something: at once, or together with the rest of a form. */
export interface Controls {
  /** Off, Ask and Allow. */
  readonly switchFor: (what: {
    place: Place;
    label: string;
    chosen: Setting;
  }) => ReactNode;
  /** A button that lets these tools follow their column again. */
  readonly putBackFor: (tools: readonly string[], words: string) => ReactNode;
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
export const PermissionList = ({ children }: { children: ReactNode }) => (
  <div className={styles.list}>
    <ColumnNames />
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

/** Every connector, one row each, below the kind of thing it is. */
export const PermissionRows = ({
  items,
  children: rowFor,
}: {
  items: readonly PermissionItem[];
  children: (item: PermissionItem) => ReactNode;
}) => (
  <Card flush>
    <PermissionList>
      {Object.entries(GROUPS)
        .map(([group, title]) => ({
          title,
          members: items.filter((item) => item.group === group),
        }))
        .filter(({ members }) => members.length > 0)
        .map(({ title, members }) => (
          <PermissionGroup key={title} title={title}>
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
  hrefToOpen,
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
  /** Where the row is open from the start, for a browser without scripts. */
  hrefToOpen?: string;
}) {
  const { id, service, label, notes, tools } = item;
  const listId = useId();
  const [isOpen, setIsOpen] = useState(startsOpen);
  const columns = permissions.columns.get(id) ?? OFF;
  const own = tools.filter(({ name }) => permissions.tools.has(name)).length;
  const isOff = columns.reads === "off" && columns.writes === "off";
  const about = [...(whyNew ? [whyNew] : []), ...notes].join(". ");
  const arrow = {
    className: `ls-reset ${styles.arrow}`,
    "aria-expanded": isOpen,
    "aria-controls": listId,
    "aria-label": `The ${tools.length} tools of ${label}`,
    children: <Icon name="chevron-down" size={16} />,
  };
  return (
    <div
      className={`${styles.row} ${isOff && own === 0 ? styles.off : ""} ${isOpen ? styles.open : ""}`}
    >
      <div className={styles.line}>
        {lead ?? <ServiceTile service={service} size={24} />}
        <div className={styles.about}>
          <div className={styles.name}>
            {title ?? label}
            {whyNew && <Badge tone="info">New</Badge>}
          </div>
          {own > 0 && <span className={styles.own}>{byThemselves(own)}</span>}
          {(changed || about) && (
            <span className={styles.note}>
              {changed && <b>{changed}</b>} {about}
            </span>
          )}
        </div>
        <div className={styles.switches}>
          {COLUMNS.map(({ column, label: name }) => (
            <div key={column} className={`${styles.switch} ${styles[column]}`}>
              {controls.switchFor({
                place: { part: id, column },
                label: `${name} of ${label}`,
                chosen: columns[column],
              })}
            </div>
          ))}
        </div>
        {hrefToOpen ? (
          // A link, so that it also opens without scripts.
          <a
            {...arrow}
            href={hrefToOpen}
            onClick={(event) => {
              event.preventDefault();
              setIsOpen(!isOpen);
            }}
          />
        ) : (
          <button {...arrow} type="button" onClick={() => setIsOpen(!isOpen)} />
        )}
      </div>
      {isOpen && (
        <div id={listId}>
          <Tools {...{ item, permissions, controls, chosen }} />
        </div>
      )}
    </div>
  );
}

/** Every tool of a connector, each with a setting of its own. */
function Tools({
  item: { id, label, tools },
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
  const [wanted, setWanted] = useState("");
  const isPhone = useIsPhone();
  const own = tools.filter(({ name }) => permissions.tools.has(name));
  const words = wanted.trim().toLowerCase();
  const found = tools.filter(({ title, careful = "" }) =>
    `${title} ${careful}`.toLowerCase().includes(words),
  );
  const isSet = (column: Column, ...settings: Setting[]) =>
    tools.some(
      (tool) =>
        tool.column === column &&
        settings.includes(settingOf(permissions, id, column, tool.name)),
    );
  const isKeptOut =
    isSet("writes", "ask", "allow") && isSet("reads", "off", "ask");
  return (
    <div className={styles.tools}>
      {isKeptOut && (
        <p className={styles.hint}>
          It only hears whether a write worked, and nothing else about it,
          because not every read is on Allow.
        </p>
      )}
      {(tools.length > MANY || own.length > 1) && (
        <div className={styles.bar}>
          {tools.length > MANY && (
            <SearchField
              value={wanted}
              onChange={setWanted}
              placeholder={`Find one of ${tools.length} tools`}
            />
          )}
          {own.length > 1 &&
            controls.putBackFor(
              own.map(({ name }) => name),
              own.length === 2 ? "Put both back" : `Put all ${own.length} back`,
            )}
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
              title={title}
              many={members.length}
              isFolded={isInTheWay}
            >
              {members.map((tool) => (
                <ToolRow
                  key={tool.name}
                  {...{ tool, controls }}
                  setting={settingOf(permissions, id, column, tool.name)}
                  isOwn={permissions.tools.has(tool.name)}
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
  title,
  many,
  isFolded,
  children,
}: {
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
    <section>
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
  tool: { name, title, careful },
  setting,
  isOwn,
  isChosen,
  controls: { switchFor, putBackFor },
}: {
  tool: ToolItem;
  setting: Setting;
  /** Whether it was set by itself, so its column doesn't count. */
  isOwn: boolean;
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
      {isOwn && (
        <span className={styles.own}>
          Set by itself {putBackFor([name], "Put back")}
        </span>
      )}
    </div>
    {switchFor({ place: { tool: name }, label: title, chosen: setting })}
  </div>
);
