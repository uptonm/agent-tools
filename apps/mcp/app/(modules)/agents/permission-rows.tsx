"use client";

import {
  Badge,
  Button,
  Card,
  Icon,
  InlineCode,
  SearchField,
  TextLink,
} from "@agent-tools/design-kit";
import type {
  ApiToolAccess,
  Column,
  Connector,
  OwnPart,
  Part,
  Service,
  Setting,
} from "@agent-tools/internal";
import {
  type MouseEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import {
  OFF,
  type Permissions,
  type Place,
  settingOf,
} from "../../../access/permissions";
import { useIsPhone } from "../../../design/use-is-phone";
import { GROUPS } from "../../../services/groups";
import { ServiceTile } from "../../../services/service-tile";
import { customIn, isCustomTool, isOff, isPendingApiTool } from "./differences";
import styles from "./permission-rows.module.css";
import {
  COLUMNS,
  columnsWith,
  SETTINGS,
  toolMatches,
  turnOff,
} from "./permission-words";

export interface ToolItem {
  readonly name: string;
  readonly startsOff?: true | undefined;
  readonly fromApi?: ApiToolAccess | undefined;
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
  readonly apiVersion?: number;
  readonly apiUnavailable?: true;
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
  readonly resetApi?: (tool: string) => ReactNode;
  /** A button that sets all of these tools. Without a setting, they follow their column again. */
  readonly buttonFor: (what: {
    tools: readonly string[];
    setting?: Setting;
    label: string;
  }) => ReactNode;
}

interface RosterTools {
  results?: readonly ToolItem[] | undefined;
  groupSettings?: string | undefined;
  catalogPage: number;
}

/** With more tools than this, a list has a field to find one. */
const MANY = 12;
const LARGE_CATALOG = 1_000;
const TOOLS_PER_COLUMN_PAGE = 40;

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
  roster?: RosterTools & {
    open: boolean;
    toggle: () => void;
    posture: ReactNode;
    /** The same disclosure works as a link when scripts are unavailable. */
    href: string;
  };
}) {
  const { id, service, icon, label, notes, tools } = item;
  const listId = useId();
  const [localOpen, setLocalOpen] = useState(startsOpen);
  const isOpen = roster?.open ?? localOpen;
  const toggle = roster?.toggle ?? (() => setLocalOpen(!isOpen));
  const columns = permissions.columns.get(id) ?? OFF;
  const defaultTools = tools.filter((tool) => !tool.fromApi);
  const { custom, stillOn } = customIn(
    { ...item, tools: defaultTools },
    permissions,
  );
  const apiCustom = tools.filter(
    (tool) => tool.fromApi && isCustomTool(tool, permissions),
  );
  const apiPending = tools.filter((tool) =>
    isPendingApiTool(tool, permissions),
  );
  const apiStillOn = tools.filter(
    (tool) =>
      tool.fromApi &&
      columns[tool.column] === "off" &&
      settingOf(permissions, id, tool.column, tool) !== "off",
  ).length;
  const others = custom.length - stillOn.length + apiCustom.length;
  const shown = columnsWith(defaultTools);
  const newTools = defaultTools.filter(
    ({ name, startsOff }) => startsOff && !permissions.tools.has(name),
  );
  const about = [...(whyNew ? [whyNew] : []), ...notes].join(". ");
  const arrow = {
    className: `ls-reset ${styles.arrow}`,
    "aria-expanded": isOpen,
    "aria-controls": listId,
    "aria-label": item.apiUnavailable
      ? `The available tools of ${label}`
      : `The ${tools.length} tools of ${label}`,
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
        {item.apiUnavailable && (
          <Badge tone="warning">API tools could not load</Badge>
        )}
        {apiPending.length > 0 && (
          <Badge tone="warning">
            {apiPending.length} new API{" "}
            {apiPending.length === 1 ? "tool" : "tools"}, off
          </Badge>
        )}
        {apiStillOn > 0 && (
          <Badge tone="warning">
            {apiStillOn} API {apiStillOn === 1 ? "tool" : "tools"} still on
          </Badge>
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
            <span className={styles.note}>
              {item.apiVersion || item.apiUnavailable
                ? `Default ${each.label.toLowerCase()}`
                : each.label}
            </span>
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
      className={`${!item.apiUnavailable && isOff(item, permissions) ? styles.off : ""} ${isOpen ? styles.open : ""}`}
      data-permission-part={id}
    >
      {roster ? (
        <a
          href={roster.href}
          className={styles.serviceRow}
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          aria-label={item.apiUnavailable ? arrow["aria-label"] : undefined}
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
          {roster && !roster.results && switches}
          {!roster?.results &&
            newTools.length > 0 &&
            controls.enableNew(
              newTools.map(({ name, column }) => ({
                tool: name,
                setting: columns[column],
              })),
            )}
          <Tools
            {...{ item, permissions, controls, chosen, roster }}
            defaultTools={defaultTools}
            {...{ custom, stillOn }}
          />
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
  roster,
  defaultTools,
  custom,
  stillOn,
}: {
  item: PermissionItem;
  permissions: Permissions;
  controls: Controls;
  /** The tool that a link leads to. */
  chosen?: string | undefined;
  roster?: RosterTools | undefined;
  defaultTools: readonly ToolItem[];
  custom: readonly string[];
  stillOn: readonly string[];
}) {
  const { id, label, tools } = item;
  const [wanted, setWanted] = useState("");
  const isPhone = useIsPhone();
  const words = wanted.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found =
    roster?.results ??
    (words.length
      ? tools.filter((tool) => toolMatches(item, tool, words))
      : tools);
  const columns = COLUMNS.map((column) => ({
    ...column,
    members: found.filter((tool) => tool.column === column.column),
  }));
  const pageSize =
    roster && !roster.results && tools.length > LARGE_CATALOG
      ? TOOLS_PER_COLUMN_PAGE
      : Math.max(1, found.length);
  const pageCount = Math.max(
    1,
    ...columns.map(({ members }) => Math.ceil(members.length / pageSize)),
  );
  const chosenIndex = columns.reduce(
    (index, { members }) =>
      Math.max(
        index,
        members.findIndex(({ name }) => name === chosen),
      ),
    -1,
  );
  const [catalogPage, setCatalogPage] = useState(
    chosenIndex >= 0
      ? Math.floor(chosenIndex / pageSize) + 1
      : (roster?.catalogPage ?? 1),
  );
  const page = Number.isSafeInteger(catalogPage)
    ? Math.min(pageCount, Math.max(1, catalogPage))
    : 1;
  const pageStart = (page - 1) * pageSize;
  const list = useRef<HTMLDivElement>(null);
  const catalogHref = (next: number) =>
    `?open=${encodeURIComponent(id)}&page=${next}`;
  const isSet = (column: Column, ...settings: Setting[]) =>
    defaultTools.some(
      (tool) =>
        tool.column === column &&
        settings.includes(settingOf(permissions, id, column, tool)),
    );
  const isKeptOut =
    isSet("writes", "ask", "allow") &&
    defaultTools.some(
      (tool) =>
        tool.column === "reads" &&
        (!tool.startsOff || permissions.tools.has(tool.name)) &&
        settingOf(permissions, id, "reads", tool) !== "allow",
    );
  const showSearch = !roster && tools.length > MANY;
  const showDefaults = !roster?.results;
  return (
    <div className={styles.tools} ref={list}>
      {showDefaults && isKeptOut && (
        <p className={styles.hint}>
          It only hears whether a write worked, and nothing else about it,
          because not every read is on Allow.
        </p>
      )}
      {showDefaults &&
        (showSearch ||
          custom.length > 1 ||
          stillOn.length > 0 ||
          roster?.groupSettings) && (
          <div className={styles.bar}>
            {showSearch && (
              <SearchField
                value={wanted}
                onChange={setWanted}
                placeholder={`Find one of ${tools.length} tools`}
              />
            )}
            {roster?.groupSettings && (
              <TextLink href={roster.groupSettings}>
                API group settings
              </TextLink>
            )}
            {stillOn.length > 0
              ? controls.buttonFor({
                  tools: stillOn,
                  setting: "off",
                  label: turnOff(stillOn.length),
                })
              : custom.length > 1 &&
                controls.buttonFor({
                  tools: custom,
                  label: roster?.groupSettings
                    ? "Reset column overrides"
                    : "Reset all",
                })}
          </div>
        )}
      {found.length === 0 && (
        <p className={styles.nothing}>No tool of {label} is called that.</p>
      )}
      {pageCount > 1 && (
        <nav className={styles.catalogPages} aria-label={`${label} tool pages`}>
          <span role="status">
            Page {page} of {pageCount}
          </span>
          {[
            { step: -1, text: "Previous" },
            { step: 1, text: "Next" },
          ].map(({ step, text }) => {
            const next = page + step;
            const available = next >= 1 && next <= pageCount;
            return (
              <Button
                key={step}
                variant="secondary"
                size={isPhone ? "touch" : "sm"}
                disabled={!available}
                href={available ? catalogHref(next) : undefined}
                onClick={(event: MouseEvent) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  setCatalogPage(next);
                  list.current?.scrollIntoView({ block: "start" });
                }}
              >
                {text}
              </Button>
            );
          })}
        </nav>
      )}
      <div className={styles.columns}>
        {columns.map(({ column, label: title, members }) => {
          if (members.length === 0) return null;
          // On a phone they're above the writes, and those are what somebody looks for.
          const isInTheWay =
            !roster &&
            column === "reads" &&
            isPhone &&
            members.length > MANY &&
            words.length === 0 &&
            !members.some(({ name }) => name === chosen);
          return (
            <ToolsOfColumn
              key={`${column} ${isInTheWay}`}
              title={title}
              many={members.length}
              column={column}
              isFolded={isInTheWay}
            >
              {members.slice(pageStart, pageStart + pageSize).map((tool) => (
                <ToolRow
                  key={tool.name}
                  {...{ tool, controls }}
                  setting={settingOf(permissions, id, column, tool)}
                  isCustom={isCustomTool(tool, permissions)}
                  isPending={isPendingApiTool(tool, permissions)}
                  isChosen={tool.name === chosen}
                  showName={Boolean(roster)}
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
  column,
  isFolded,
  children,
}: {
  title: string;
  many: number;
  column: Column;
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
    <section data-permission-column={column}>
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
  tool: { name, title, careful, mostIs, fromApi },
  setting,
  isCustom,
  isChosen,
  isPending,
  showName,
  controls: { switchFor, buttonFor, resetApi },
}: {
  tool: ToolItem;
  setting: Setting;
  /** Whether it has a setting of its own, so its column doesn't count. */
  isCustom: boolean;
  isChosen: boolean;
  isPending: boolean;
  showName: boolean;
  controls: Controls;
}) => (
  <div
    id={isChosen ? name : undefined}
    data-permission-tool={name}
    className={`${styles.tool} ${isChosen ? styles.isChosen : ""}`}
  >
    <div className={styles.about}>
      <span>{title}</span>
      {showName && <InlineCode>{name}</InlineCode>}
      {careful && <span className={styles.careful}>{careful}</span>}
      {isPending && <Badge tone="warning">New, off</Badge>}
      {isCustom && (
        <span className={styles.custom}>
          Custom{" "}
          {fromApi
            ? resetApi?.(name)
            : buttonFor({ tools: [name], label: "Reset" })}
        </span>
      )}
    </div>
    {switchFor({
      place: { tool: name, ...(fromApi && { since: fromApi.since }) },
      label: title,
      chosen: setting,
      mostIs,
    })}
  </div>
);
