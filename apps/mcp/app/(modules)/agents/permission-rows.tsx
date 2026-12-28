"use client";

import { Badge, Card, Icon, SearchField } from "@agent-tools/design-kit";
import type {
  ApiToolAccess,
  Column,
  Connector,
  GitHubCredential,
  OwnPart,
  Part,
  Service,
  Setting,
} from "@agent-tools/internal";
import {
  type ReactNode,
  useDeferredValue,
  useId,
  useLayoutEffect,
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
import { AccessMeter } from "./access-summary";
import { customIn, isCustomTool, isPendingApiTool } from "./differences";
import styles from "./permission-rows.module.css";
import {
  COLUMNS,
  columnsWith,
  SETTINGS,
  toolMatches,
  turnOff,
} from "./permission-words";

export interface ToolItem {
  readonly githubCredential?: GitHubCredential | undefined;
  readonly name: string;
  readonly startsOff?: true | undefined;
  readonly groupLabel?: string | undefined;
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
export type Controls = {
  /** Off, Ask and Allow. */
  readonly switchFor: (what: {
    place: Place;
    label: string;
    chosen: Setting;
    mostIs?: "ask" | undefined;
  }) => ReactNode;
} & (
  | { readonly resetTool: (tool: string, api: boolean) => ReactNode }
  | {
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
);

export interface RosterTools {
  open?: boolean | undefined;
  toggle?: (() => void) | undefined;
  results?: readonly ToolItem[] | undefined;
}

interface SavedTools extends RosterTools {
  hasGlobalSearch: boolean;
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
      {[[OWN_GROUP, "Agent Tools"], ...Object.entries(GROUPS)]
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
  /** Where the row is open from the start, for a browser without scripts. */
  hrefToOpen?: string;
  roster?: SavedTools;
}) {
  const { id, service, icon, label, notes, tools } = item;
  const listId = useId();
  const [localOpen, setLocalOpen] = useState(startsOpen);
  const isOpen = roster?.open ?? localOpen;
  // An accordion can remove thousands of rows above the clicked header.
  // Only restore the header after an explicit open, never during search.
  const link = useRef<HTMLAnchorElement>(null);
  const opening = useRef(false);
  const toggle = () => {
    opening.current = !isOpen;
    if (roster?.toggle) roster.toggle();
    else setLocalOpen(!isOpen);
  };
  useLayoutEffect(() => {
    if (isOpen && opening.current)
      link.current?.scrollIntoView({ block: "nearest" });
    opening.current = false;
  }, [isOpen]);
  const columns = permissions.columns.get(id) ?? OFF;
  const defaultTools = tools.filter((tool) => !tool.fromApi);
  const { custom, stillOn } = customIn(
    { ...item, tools: defaultTools },
    permissions,
  );
  const others = custom.length - stillOn.length;
  const shown = columnsWith(defaultTools);
  const newTools = defaultTools.filter(
    ({ name, startsOff }) => startsOff && !permissions.tools.has(name),
  );
  const about = [...(whyNew ? [whyNew] : []), ...notes].join(". ");
  const switches = !roster && (
    <div className={styles.switches}>
      {/* One without a switch keeps its place, so the others stay below their name. */}
      {COLUMNS.map((each) => (
        <div
          key={each.column}
          className={`${styles.switch} ${styles[each.column]}`}
        >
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
  const visibleCount = (roster?.results ?? tools).length;
  const arrow = {
    className: `ls-reset ${styles.arrow}`,
    "aria-expanded": isOpen,
    "aria-controls": listId,
    "aria-describedby":
      [title && `${listId}-agent`, roster && `${listId}-counts`]
        .filter(Boolean)
        .join(" ") || undefined,
    "aria-label": item.apiUnavailable
      ? `The available tools of ${label}`
      : `The ${visibleCount} ${visibleCount === 1 ? "tool" : "tools"} of ${label}`,
    children: (
      <Icon name={roster ? "chevron-right" : "chevron-down"} size={16} />
    ),
  };
  return (
    <div className={isOpen ? styles.open : undefined} data-permission-part={id}>
      <div className={`${styles.line} ${roster ? styles.rosterLine : ""}`}>
        {lead ?? (
          <ServiceTile
            service={service}
            icon={icon}
            part={roster?.hasGlobalSearch ? id : undefined}
            size={24}
          />
        )}
        <div className={styles.about}>
          <div className={styles.name}>
            <span id={title ? `${listId}-agent` : undefined}>
              {title ?? label}
            </span>
            {!roster && whyNew && <Badge tone="info">New</Badge>}
          </div>
          {roster?.hasGlobalSearch && (
            <span aria-hidden="true" className={styles.note}>
              {visibleCount.toLocaleString("en")}{" "}
              {visibleCount === 1 ? "tool" : "tools"}
            </span>
          )}
          {!roster && newTools.length > 0 && (
            <Badge tone="warning">{newTools.length} new, off</Badge>
          )}
          {item.apiUnavailable && (
            <Badge tone="warning">API tools could not load</Badge>
          )}
          {!roster && stillOn.length > 0 && (
            <Badge tone="warning">{`${stillOn.length} still on`}</Badge>
          )}
          {!roster && others > 0 && (
            <span className={styles.custom}>{`${others} custom`}</span>
          )}
          {(changed || about) && !roster && (
            <span className={styles.note}>
              {changed && <b>{changed}</b>} {about}
            </span>
          )}
        </div>
        {roster ? (
          <AccessMeter
            descriptionId={`${listId}-counts`}
            item={item}
            tools={roster.results}
            permissions={permissions}
          />
        ) : (
          switches
        )}
        {hrefToOpen ? (
          // A link, so that it also opens without scripts.
          <a
            {...arrow}
            ref={link}
            href={hrefToOpen}
            onKeyDown={(event) => {
              if (
                event.key !== " " ||
                event.repeat ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey
              )
                return;
              event.preventDefault();
              toggle();
            }}
            onClick={(event) => {
              if (
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey
              )
                return;
              event.preventDefault();
              toggle();
            }}
          />
        ) : (
          <button {...arrow} type="button" onClick={toggle} />
        )}
      </div>
      {isOpen && (
        <div id={listId} className={roster ? styles.editor : undefined}>
          {roster && !roster.results && (
            <>
              {whyNew && <span className={styles.a11y}>{whyNew}</span>}
              <span className={styles.a11y}>Changes save immediately.</span>
            </>
          )}
          {roster?.results && (
            <p className={styles.hint}>Changes save immediately.</p>
          )}
          {!roster &&
            "enableNew" in controls &&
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
  roster?: SavedTools | undefined;
  defaultTools: readonly ToolItem[];
  custom: readonly string[];
  stillOn: readonly string[];
}) {
  const { id, label, tools } = item;
  const [wanted, setWanted] = useState("");
  const deferred = useDeferredValue(wanted);
  const words = deferred.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found =
    roster?.results ??
    (words.length
      ? tools.filter((tool) => toolMatches(item, tool, words))
      : tools);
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
  const showSearch =
    !roster?.hasGlobalSearch && !roster?.results && tools.length > MANY;
  const showDefaults = !roster?.results;
  const preset = !roster && "buttonFor" in controls;
  return (
    <div className={styles.tools}>
      {roster && showDefaults && item.notes.length > 0 && (
        <span className={styles.a11y}>{item.notes.join(". ")}</span>
      )}
      {showDefaults && isKeptOut && (
        <p className={styles.hint}>
          It only hears whether a write worked, and nothing else about it,
          because not every read is on Allow.
        </p>
      )}
      {(showSearch ||
        (preset && (custom.length > 1 || stillOn.length > 0))) && (
        <div className={styles.bar}>
          {showSearch && (
            <SearchField
              value={wanted}
              aria-label={`Search ${label} tools`}
              onChange={setWanted}
              placeholder={`Find one of ${tools.length} tools`}
            />
          )}
          {preset &&
            (stillOn.length > 0
              ? controls.buttonFor({
                  tools: stillOn,
                  setting: "off",
                  label: turnOff(stillOn.length),
                })
              : custom.length > 1 &&
                controls.buttonFor({
                  tools: custom,
                  label:
                    item.apiVersion !== undefined
                      ? "Reset column overrides"
                      : "Reset all",
                }))}
        </div>
      )}
      {found.length === 0 && (
        <p className={styles.nothing}>No tool of {label} is called that.</p>
      )}
      {roster && item.apiVersion !== undefined ? (
        <ToolGroups
          {...{ item, controls, permissions, chosen }}
          tools={found}
          searching={Boolean(roster.results || words.length)}
        />
      ) : (
        <ToolColumns
          {...{ item, controls, permissions, chosen }}
          tools={found}
          saved={Boolean(roster)}
          searching={words.length > 0}
        />
      )}
    </div>
  );
}

interface ToolSection {
  item: PermissionItem;
  tools: readonly ToolItem[];
  controls: Controls;
  permissions: Permissions;
  chosen?: string | undefined;
  searching: boolean;
}

/** API categories are headings, never an extra step to reach a tool. */
function ToolGroups(section: ToolSection) {
  const { tools } = section;
  const groupId = useId();
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [filtered, setFiltered] = useState<{
    results: string;
    folded: Set<string>;
  }>();
  // A fresh search reveals its hits. Manual folds apply only to those
  // results, leaving the user's unfiltered choices intact.
  const results = section.searching
    ? tools.map(({ name }) => name).join(" ")
    : "";
  const closed = section.searching
    ? filtered?.results === results
      ? filtered.folded
      : new Set<string>()
    : folded;
  const grouped = Map.groupBy(tools, (tool) => tool.fromApi?.group);
  return [...grouped].map(([group, members]) => {
    const first = members[0];
    if (!first) return null;
    const id = group ?? "standard";
    const open = !closed.has(id);
    const descriptionId = `${groupId}-${id}`;
    return (
      <section key={id} data-tool-group={id}>
        <h4>
          <button
            type="button"
            className={`ls-reset ${styles.toolGroup}`}
            aria-expanded={open}
            aria-describedby={descriptionId}
            onClick={() => {
              const next = new Set(closed);
              if (!next.delete(id)) next.add(id);
              if (section.searching) setFiltered({ results, folded: next });
              else setFolded(next);
            }}
          >
            <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
            <span className={styles.groupLabel}>
              {group
                ? (first.groupLabel ?? group).split(": ")[0]
                : "Standard tools"}
            </span>
            <AccessMeter
              descriptionId={descriptionId}
              item={section.item}
              tools={members}
              permissions={section.permissions}
            />
          </button>
        </h4>
        {open && <ToolColumns {...section} tools={members} saved />}
      </section>
    );
  });
}

function ToolColumns({
  item,
  tools,
  controls,
  permissions,
  chosen,
  saved,
  searching,
}: ToolSection & { saved: boolean }) {
  const isPhone = useIsPhone();
  return (
    <div className={styles.columns}>
      {COLUMNS.map(({ column, label }) => {
        const members = tools.filter((tool) => tool.column === column);
        if (!members.length) return null;
        const fold =
          !saved &&
          column === "reads" &&
          isPhone &&
          members.length > MANY &&
          !searching &&
          !members.some(({ name }) => name === chosen);
        return (
          <ToolsOfColumn
            key={`${column} ${fold}`}
            title={label}
            many={members.length}
            column={column}
            isFolded={fold}
          >
            {members.map((tool) => (
              <ToolRow
                key={tool.name}
                {...{ tool, controls }}
                setting={settingOf(permissions, item.id, column, tool)}
                isCustom={isCustomTool(tool, permissions)}
                isPending={isPendingApiTool(tool, permissions)}
                isChosen={tool.name === chosen}
                showName={saved}
              />
            ))}
          </ToolsOfColumn>
        );
      })}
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
  tool: { name, title, careful, mostIs, fromApi, startsOff, githubCredential },
  setting,
  isCustom,
  isChosen,
  isPending,
  showName,
  controls,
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
      {githubCredential && (
        <span className="ls-help">
          {githubCredential.route} · {githubCredential.state}.{" "}
          {githubCredential.reason}
        </span>
      )}
      {careful && (
        <span className={showName ? styles.a11y : styles.careful}>
          {careful}
        </span>
      )}
      {!showName && isPending && <Badge tone="warning">New, off</Badge>}
      {showName && (isPending || isCustom || mostIs || startsOff) && (
        <span className={styles.a11y}>
          {isPending
            ? "New, off"
            : isCustom
              ? "Custom"
              : startsOff
                ? "Starts off"
                : ""}
          {mostIs === "ask" && " Ask at most"}
        </span>
      )}
    </div>
    <div className={showName ? styles.choices : styles.presetChoices}>
      {isCustom && (
        <span className={styles.custom}>
          {!showName && "Custom "}
          {"resetTool" in controls
            ? controls.resetTool(name, Boolean(fromApi))
            : controls.buttonFor({ tools: [name], label: "Reset" })}
        </span>
      )}
      {controls.switchFor({
        place: { tool: name, ...(fromApi && { since: fromApi.since }) },
        label: title,
        chosen: setting,
        mostIs,
      })}
    </div>
  </div>
);
