import {
  AppShell,
  BottomSheet,
  BottomTabBar,
  Breadcrumb,
  Button,
  CountBadge,
  Icon,
  ListRow,
  PageHeader,
  Popover,
  SegmentedControl,
  Sidebar,
} from "@agent-tools/design-kit";
import { type CSSProperties, type ReactNode, useState } from "react";
import { SECTIONS, TABS } from "../../../../../apps/mcp/frame/modules";
import {
  add,
  connected,
  dateLabel,
  days,
  disconnected,
  type Model,
  machines,
  models,
  money,
  number,
  type Provider,
  plans,
  processed,
  providers,
  type RecordDay,
  share,
  type Totals,
  tokens,
} from "./data";

const usage = { path: "/", icon: "clock", label: "Usage" };
const waiting = 2;
const sections = SECTIONS.map(({ title, modules }) => ({
  title,
  items: [...modules, ...(title ? [] : [usage])].map(
    ({ path, icon, label }) => ({
      id: path,
      icon,
      label,
      href: path === "/" ? path : undefined,
      trail: path === "/approvals" && (
        <CountBadge count={waiting} label="waiting" />
      ),
    }),
  ),
}));
const moreItems = sections
  .flatMap(({ items }) => items)
  .filter(({ id }) => !TABS.some(({ path }) => id === path));

type Range = 7 | 30;
const rangeFromUrl: Range =
  new URLSearchParams(location.search).get("days") === "7" ? 7 : 30;
const query = (range: Range) => (range === 7 ? "?days=7" : "");
const providerHref = (provider: Provider, range: Range) =>
  `/providers/${provider}${query(range)}`;
const modelHref = (model: Model, range: Range) =>
  `/models/${model.id}${query(range)}`;

/** The site's own mark, as the account menu has it. */
const WorkspaceMark = () => (
  <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
    <path
      fill="#f4f4f6"
      d="M4 0h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z"
    />
    <path fill="#0f0f11" d="M4 3h2v5H4ZM10 3h2v4h-2ZM6 10h4v1a2 2 0 0 1-4 0Z" />
  </svg>
);

const Account = () => (
  <button type="button" className="ls-reset ls-ws">
    <WorkspaceMark />
    <span className="ls-trunc">Agent Tools</span>
    <Icon name="chevron-down" size={12} color="text-muted" />
  </button>
);

function Shell({
  trail,
  children,
}: {
  trail?: { label: string; href?: string }[];
  children: ReactNode;
}) {
  const [more, setMore] = useState(false);
  return (
    <div className="usage-shell">
      <AppShell
        height="100%"
        sidebar={
          <Sidebar account={<Account />} active="/" sections={sections} />
        }
        header={
          <PageHeader
            title={trail ? undefined : "Usage"}
            breadcrumb={trail && <Breadcrumb items={trail} />}
          />
        }
      >
        {children}
      </AppShell>
      <div className="phone-tabs">
        <BottomTabBar
          active="more"
          items={[
            ...TABS.map(({ path, label, icon }) => ({
              id: path,
              label,
              icon,
              count: path === "/approvals" ? waiting : 0,
            })),
            { id: "more", label: "More", icon: "menu" },
          ]}
          onChange={(id) => {
            if (id === "more") setMore(true);
          }}
        />
      </div>
      <BottomSheet open={more} onClose={() => setMore(false)} title="Workspace">
        {moreItems.map(({ id, label, icon, href }) => (
          <ListRow
            key={id}
            title={label}
            lead={<Icon name={icon} size={16} />}
            href={href}
            selected={id === "/"}
            onClick={id === "/" ? () => setMore(false) : undefined}
          />
        ))}
      </BottomSheet>
    </div>
  );
}

function Mark({
  provider,
  dot = false,
}: {
  provider: Provider;
  dot?: boolean;
}) {
  const branding = providers[provider];
  return (
    <span
      className="provider-mark"
      style={{ "--provider": branding.color } as CSSProperties}
      aria-hidden="true"
    >
      {dot && <i className="provider-dot" />}
      <img
        className={branding.mark.endsWith("-color") ? undefined : "mono-mark"}
        src={`/marks/${branding.mark}.svg`}
        alt=""
        width="16"
        height="16"
      />
    </span>
  );
}

function PanelHeader({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="panel-head">
      <h2 id={id}>{title}</h2>
      {children}
    </header>
  );
}

function RangePicker({
  range,
  setRange,
}: {
  range: Range;
  setRange: (value: Range) => void;
}) {
  return (
    <Popover
      label="Date range"
      align="end"
      width={172}
      trigger={
        <Button icon="calendar" iconEnd="chevron-down" size="sm">
          Last {range} days
        </Button>
      }
    >
      {(close: () => void) => (
        <div className="range-options">
          {([7, 30] as const).map((value) => (
            <Button
              key={value}
              block
              variant={value === range ? "raised" : "ghost"}
              onClick={() => {
                setRange(value);
                close();
              }}
            >
              Last {value} days
            </Button>
          ))}
        </div>
      )}
    </Popover>
  );
}

type Plan = (typeof plans)[number];

function PlanGroup({
  plan,
  range,
  detail = false,
}: {
  plan: Plan;
  range: Range;
  detail?: boolean;
}) {
  const { provider, banked, windows } = plan;
  const tightest = Math.max(...windows.map(({ used }) => used));
  const name = (
    <span className="plan-name">
      <Mark provider={provider} />
      <strong>{providers[provider].name}</strong>
    </span>
  );
  const headroom = (
    <span className={`headroom ${tightest >= 85 ? "warning" : ""}`}>
      {100 - tightest}% left
    </span>
  );
  return (
    <li
      className="plan"
      style={{ "--provider": providers[provider].color } as CSSProperties}
    >
      {detail ? (
        <div className="plan-heading">
          {name}
          {headroom}
        </div>
      ) : (
        <a className="plan-heading" href={providerHref(provider, range)}>
          {name}
          {headroom}
          <Icon name="chevron-right" size={13} />
        </a>
      )}
      <ul className="windows">
        {windows.map(({ label, used, pace, reset }) => (
          <li
            className={used >= 85 ? "window near-limit" : "window"}
            key={label}
          >
            <div className="window-label">
              <span>{label}</span>
              <time>{reset}</time>
            </div>
            <div className="window-meter">
              <div className={`meter ${used >= 85 ? "warning" : ""}`}>
                <meter
                  min={0}
                  max={100}
                  value={used}
                  aria-label={`${providers[provider].name}, ${label} plan use`}
                  aria-valuetext={`${used}% used. At even pace, ${pace}% would be used.`}
                />
                <i
                  className="pace-mark"
                  style={{ left: `${pace}%` }}
                  title={`${pace}% at even pace`}
                />
              </div>
              <span className={used >= 85 ? "warning" : undefined}>
                {used}%
              </span>
            </div>
          </li>
        ))}
      </ul>
      {banked && (
        <p className="banked">
          <Icon name="history" size={12} />
          {banked}
        </p>
      )}
    </li>
  );
}

function Limits({ range, plan }: { range: Range; plan?: Plan }) {
  return (
    <section className="panel limits" aria-labelledby="limits-title">
      <PanelHeader id="limits-title" title="Plan limits">
        <span className="snapshot">
          <Icon name="history" size={13} />
          Checked Dec 26, 12:08 AM ET
        </span>
      </PanelHeader>
      <div className="limit-key">
        <span>Reset times in ET</span>
        <span>
          <i />
          Even pace
        </span>
      </div>
      <ul className="plan-list">
        {(plan ? [plan] : plans).map((entry) => (
          <PlanGroup
            key={entry.provider}
            plan={entry}
            range={range}
            detail={Boolean(plan)}
          />
        ))}
      </ul>
    </section>
  );
}

type Point = [number, number];
function curve(points: Point[]) {
  const [first, ...rest] = points;
  if (!first) return "";
  let [previousX, previousY] = first;
  let path = `${previousX} ${previousY}`;
  for (const [x, y] of rest) {
    const mid = (previousX + x) / 2;
    path += ` C${mid} ${previousY},${mid} ${y},${x} ${y}`;
    [previousX, previousY] = [x, y];
  }
  return path;
}

function Chart({ dates, records }: { dates: string[]; records: RecordDay[] }) {
  const series = connected.filter((provider) =>
    records.some((row) => row.provider === provider),
  );
  const dayTotal = dates.map(
    (day) => add(records.filter((row) => row.day === day)).cents,
  );
  const step = Math.max(
    1000,
    Math.ceil(Math.max(...dayTotal) / 4 / 5000) * 5000,
  );
  const max = step * 4;
  const width = 680;
  const height = 170;
  let previous = dates.map(() => 0);
  const layers = series.map((provider) => {
    const current = dates.map(
      (day, index) =>
        (previous[index] ?? 0) +
        add(
          records.filter((row) => row.day === day && row.provider === provider),
        ).cents,
    );
    const points = (values: number[]): Point[] =>
      values.map((value, index) => [
        (width * index) / (dates.length - 1),
        height * (1 - value / max),
      ]);
    const edge = curve(points(current));
    const bottom = curve(points(previous).reverse());
    previous = current;
    return { provider, edge, area: `M${edge} L${bottom} Z` };
  });
  return (
    <figure className="daily">
      <figcaption>
        <h3>Daily cost</h3>
        <span>USD</span>
      </figcaption>
      <div
        className="chart"
        role="img"
        aria-label="Estimated daily cost stacked by provider. Exact values are in the Day breakdown."
      >
        <div className="axis-y" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((tick) => (
            <span key={tick}>${(tick * step) / 100}</span>
          ))}
        </div>
        <div className="plot" aria-hidden="true">
          <div className="grid-lines">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
          >
            {layers.map(({ provider, edge, area }) => (
              <g key={provider} style={{ color: providers[provider].color }}>
                <path className="area" d={area} fill="currentColor" />
                <path
                  className="edge"
                  d={`M${edge}`}
                  fill="none"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </svg>
        </div>
        <div className="axis-x" aria-hidden="true">
          {dates.map((day, index) => {
            const ticks =
              dates.length === 7 ? [0, 2, 4, 6] : [0, 7, 14, 21, 29];
            return (
              ticks.includes(index) && (
                <span
                  key={day}
                  style={{ left: `${(100 * index) / (dates.length - 1)}%` }}
                >
                  {dateLabel(day)}
                </span>
              )
            );
          })}
        </div>
      </div>
      <ul className="legend" aria-label="Chart series">
        {series.map((provider) => (
          <li key={provider}>
            <i
              className="provider-dot"
              style={{ background: providers[provider].color }}
            />
            {providers[provider].name}
          </li>
        ))}
      </ul>
    </figure>
  );
}

function TokenTotals({ total }: { total: Totals }) {
  const metrics = [
    ["Processed tokens", tokens(processed(total))],
    ["Cached input", tokens(total.cached)],
    ["Uncached input", tokens(total.uncached)],
    ["Output", tokens(total.output)],
    ["Cache savings", money(total.saved)],
  ];
  return (
    <dl className="token-totals">
      {metrics.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Spend({
  range,
  setRange,
  dates,
  records,
  all = false,
}: {
  range: Range;
  setRange: (range: Range) => void;
  dates: string[];
  records: RecordDay[];
  all?: boolean;
}) {
  const first = dates[0];
  if (!first) return null;
  const last = dates.at(-1) ?? first;
  const total = add(records);
  return (
    <section className="panel spend" aria-labelledby="spend-title">
      <PanelHeader id="spend-title" title="Estimated cost">
        <RangePicker range={range} setRange={setRange} />
      </PanelHeader>
      <div className="headline">
        <p className="total-cost">{money(total.cents)}</p>
        <div className="headline-meta">
          <strong>{number(total.sessions)} sessions</strong>
          <span>
            {dateLabel(first)} – {dateLabel(last)}, 2026
          </span>
        </div>
        <p className="estimate-note">
          <Icon name="info" size={14} />
          {all
            ? "API estimate excludes 4.6% unpriced records"
            : "API estimate for this selection"}
        </p>
      </div>
      <Chart dates={dates} records={records} />
      <TokenTotals total={total} />
    </section>
  );
}

function ProviderList({
  range,
  records,
}: {
  range: Range;
  records: RecordDay[];
}) {
  const total = add(records);
  return (
    <section className="panel provider-list" aria-labelledby="providers-title">
      <PanelHeader id="providers-title" title="Providers">
        <span className="muted">{connected.length} enabled</span>
      </PanelHeader>
      <ul>
        {connected.map((provider) => {
          const entry = add(records.filter((row) => row.provider === provider));
          return (
            <li key={provider}>
              <a className="provider-row" href={providerHref(provider, range)}>
                <Mark provider={provider} dot />
                <span className="provider-info">
                  <strong>{providers[provider].name}</strong>
                  <span>
                    {number(entry.sessions)} sessions
                    {machines[provider].length > 1 &&
                      ` · ${machines[provider].length} machines`}
                  </span>
                </span>
                <span className="provider-values">
                  <strong>{money(entry.cents)}</strong>
                  <span>
                    {share(entry.cents, total.cents).toFixed(1)}% ·{" "}
                    {tokens(processed(entry))} tokens
                  </span>
                </span>
                <Icon name="chevron-right" size={13} />
              </a>
            </li>
          );
        })}
        {disconnected.map((provider) => (
          <li className="provider-row disconnected" key={provider}>
            <Mark provider={provider} dot />
            <span className="provider-info">
              <strong>{providers[provider].name}</strong>
              <span>Usage disabled</span>
            </span>
            <Button size="sm" href={providerHref(provider, range)}>
              Enable
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type BreakdownRow = {
  id: string;
  label: string;
  total: Totals;
  provider?: Provider;
  href?: string;
};
function Breakdown({
  range,
  dates,
  selection,
  dayOnly = false,
}: {
  range: Range;
  dates: string[];
  selection: Model[];
  dayOnly?: boolean;
}) {
  const [group, setGroup] = useState(dayOnly ? "Day" : "Model");
  const [page, setPage] = useState(0);
  const records = selection.flatMap(({ byDay }) => byDay.slice(-range));
  const total = add(records);
  const byModel = group === "Model";
  const rows: BreakdownRow[] = byModel
    ? selection
        .map((model) => ({
          id: model.id,
          label: model.name,
          provider: model.provider,
          href: modelHref(model, range),
          total: add(model.byDay.slice(-range)),
        }))
        .sort((a, b) => b.total.cents - a.total.cents)
    : dates.toReversed().map((day) => ({
        id: day,
        label: dateLabel(day),
        total: add(records.filter((row) => row.day === day)),
      }));
  const pageSize = 7;
  const lastPage = Math.ceil(rows.length / pageSize) - 1;
  const currentPage = Math.min(page, lastPage);
  const shown = byModel
    ? rows
    : rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return (
    <section className="panel breakdown" aria-labelledby="breakdown-title">
      <PanelHeader
        id="breakdown-title"
        title={dayOnly ? "By day" : "Breakdown"}
      >
        {!dayOnly && (
          <SegmentedControl
            label="Group usage by"
            value={group}
            options={["Model", "Day"]}
            onChange={(value) => {
              setGroup(value);
              setPage(0);
            }}
          />
        )}
      </PanelHeader>
      <table aria-labelledby="breakdown-title">
        <thead>
          <tr>
            <th scope="col">{group}</th>
            <th scope="col">Cost</th>
            <th scope="col">Share</th>
            <th scope="col">Tokens</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ id, label, total: row, provider, href }) => {
            const portion = share(row.cents, total.cents);
            return (
              <tr key={id}>
                <th scope="row">
                  {href && provider ? (
                    <a className="model-link" href={href}>
                      <Mark provider={provider} />
                      <span>
                        <strong>{label}</strong>
                        <small>{providers[provider].name}</small>
                      </span>
                      <Icon name="chevron-right" size={12} />
                    </a>
                  ) : (
                    <span className="day-label">{label}</span>
                  )}
                </th>
                <td className="cell-cost">{money(row.cents)}</td>
                <td className="cell-share">
                  <span className="share-meter" aria-hidden="true">
                    <i
                      style={{
                        width: `${portion}%`,
                        background: provider
                          ? providers[provider].color
                          : undefined,
                      }}
                    />
                  </span>
                  {portion.toFixed(1)}%
                </td>
                <td>{tokens(processed(row))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!byModel && lastPage > 0 && (
        <div className="pager">
          <span>
            {currentPage + 1} of {lastPage + 1}
          </span>
          <Button
            size="sm"
            icon="chevron-left"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            iconEnd="chevron-right"
            disabled={currentPage === lastPage}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}

function Sources({
  provider,
  sessions,
}: {
  provider: (typeof connected)[number];
  sessions: number;
}) {
  const names = machines[provider];
  const first = names.length === 1 ? sessions : Math.round(sessions * 0.64);
  return (
    <section className="panel sources" aria-labelledby="sources-title">
      <PanelHeader id="sources-title" title="Machines" />
      <ul>
        {names.map((name, index) => (
          <li key={name}>
            <Icon name="laptop" size={16} />
            <strong>{name}</strong>
            <span>
              {number(index === 0 ? first : sessions - first)} sessions
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Sketch() {
  const [range, updateRange] = useState<Range>(rangeFromUrl);
  const setRange = (value: Range) => {
    updateRange(value);
    history.replaceState(null, "", location.pathname + query(value));
  };
  const dates = days.slice(-range);
  const [, route, slug, modelName] = location.pathname.split("/");
  const provider = Object.hasOwn(providers, slug ?? "")
    ? (slug as Provider)
    : undefined;
  const model =
    route === "models"
      ? models.find(({ id }) => id === `${slug}/${modelName}`)
      : undefined;
  const detail = Boolean(provider && (route === "providers" || model));
  const selection =
    detail && provider
      ? models.filter((row) =>
          model ? row === model : row.provider === provider,
        )
      : models;
  const records = selection.flatMap(({ byDay }) => byDay.slice(-range));
  const plan = plans.find((entry) => entry.provider === provider);
  const trail =
    detail && provider
      ? [
          { label: "Usage", href: `/${query(range)}` },
          {
            label: providers[provider].name,
            href: model && providerHref(provider, range),
          },
          ...(model ? [{ label: "Model" }] : []),
        ]
      : undefined;

  if (detail && provider && !plan) {
    return (
      <Shell trail={trail}>
        <div className="usage-page setup">
          <section className="panel" aria-labelledby="enable-title">
            <PanelHeader
              id="enable-title"
              title={`Enable ${providers[provider].name}`}
            >
              <Mark provider={provider} />
            </PanelHeader>
            <div className="setup-body">
              <p>
                Enable usage collection for {providers[provider].name} in T3
                Code. Its sessions and token estimates will appear here after
                the first sync.
              </p>
            </div>
          </section>
        </div>
      </Shell>
    );
  }

  return (
    <Shell trail={trail}>
      <div
        className={`usage-page ${detail ? "detail-page" : ""} ${model ? "model-page" : ""}`}
      >
        {detail && provider && (
          <div className="detail-heading">
            <Mark provider={provider} dot />
            <div>
              <h1>{model ? model.name : providers[provider].name}</h1>
              {model && <p>{providers[provider].name}</p>}
            </div>
          </div>
        )}
        {!model && (
          <aside className="usage-rail" aria-label="Provider usage">
            <Limits range={range} plan={plan} />
            {!detail && <ProviderList range={range} records={records} />}
            {detail && plan && (
              <Sources
                provider={plan.provider}
                sessions={add(records).sessions}
              />
            )}
          </aside>
        )}
        <div className="usage-main">
          <Spend
            range={range}
            setRange={setRange}
            dates={dates}
            records={records}
            all={!detail}
          />
          <Breakdown
            key={range}
            range={range}
            dates={dates}
            selection={selection}
            dayOnly={Boolean(model)}
          />
        </div>
      </div>
    </Shell>
  );
}
