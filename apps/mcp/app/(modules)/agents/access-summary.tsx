import type { PartId, Setting, Tool } from "@agent-tools/internal";
import { type Permissions, settingOf } from "../../../access/permissions";
import type { PermissionItem } from "./permission-rows";
import styles from "./roster.module.css";

const labels = { allow: "Allow", ask: "Ask", off: "Off" } as const;
const settings = ["allow", "ask", "off"] as const;

type AccessTool = Pick<Tool, "name" | "fromApi" | "startsOff" | "mostIs"> & {
  column: "reads" | "writes";
  title: string;
};

export function countAccess(
  id: PartId | undefined,
  tools: readonly AccessTool[],
  permissions: Permissions,
) {
  const posture = { allow: 0, ask: 0, off: 0 };
  const read = { allow: 0, ask: 0, off: 0 };
  const write: Record<Setting, string[]> = { allow: [], ask: [], off: [] };
  for (const tool of tools) {
    const setting = settingOf(permissions, id, tool.column, tool);
    posture[setting] += 1;
    if (tool.column === "reads") read[setting] += 1;
    else write[setting].push(tool.title);
  }
  return { posture, read, write };
}

export function accessFor(
  item: PermissionItem,
  permissions: Permissions,
  api?: Access,
) {
  const { posture, read, write } = countAccess(
    item.id,
    item.tools,
    permissions,
  );
  if (api) {
    for (const setting of settings) {
      posture[setting] += api.posture[setting];
      read[setting] += api.read[setting];
      write[setting].push(...api.write[setting]);
    }
  }
  return { label: item.label, posture, read, write };
}

export type PostureCounts = ReturnType<typeof countAccess>["posture"];
export type Access = ReturnType<typeof countAccess>;
const numbers = new Intl.NumberFormat("en");

/** One scale and palette for the whole agent, a service, and a tool group. */
function Track({ counts }: { counts: PostureCounts }) {
  return (
    <span className={styles.track} aria-hidden="true">
      {settings
        .filter((setting) => counts[setting] > 0)
        .map((setting) => (
          <span
            key={setting}
            data-setting={setting}
            style={{ flexGrow: counts[setting] }}
          />
        ))}
    </span>
  );
}

export function AccessMeter({
  descriptionId,
  item,
  permissions,
  tools = item.tools,
}: {
  descriptionId: string;
  item: PermissionItem;
  permissions: Permissions;
  tools?: PermissionItem["tools"];
}) {
  const { posture } = countAccess(item.id, tools, permissions);
  return (
    <span data-access-meter="">
      <Track counts={posture} />
      <span id={descriptionId} hidden>
        {settings
          .map(
            (setting) =>
              `${numbers.format(posture[setting])} ${labels[setting]}`,
          )
          .join(", ")}
      </span>
    </span>
  );
}

export function Posture({
  counts,
  compact = false,
}: {
  counts: PostureCounts;
  compact?: boolean;
}) {
  const total = counts.allow + counts.ask + counts.off;
  if (!total) return null;
  return (
    <div className={styles.posture} data-compact={compact || undefined}>
      {!compact && (
        <div className={styles.postureHeading}>
          <span>Tool permissions</span>
          <span>{numbers.format(total)} tools</span>
        </div>
      )}
      <Track counts={counts} />
      <div className={styles.legend}>
        {settings.map((setting) => (
          <span key={setting}>
            <strong>{numbers.format(counts[setting])}</strong> {labels[setting]}
          </span>
        ))}
      </div>
    </div>
  );
}

function writeWords(
  services: ReturnType<typeof accessFor>[],
  setting: "allow" | "ask",
) {
  const withWrites = services.filter(
    (service) => service.write[setting].length,
  );
  const total = withWrites.reduce(
    (sum, service) => sum + service.write[setting].length,
    0,
  );
  return total <= 3
    ? withWrites
        .flatMap((service) =>
          service.write[setting].map((title) => `${title} in ${service.label}`),
        )
        .join(" · ")
    : withWrites
        .map(
          (service) =>
            `${service.label} (${numbers.format(service.write[setting].length)})`,
        )
        .join(", ");
}

export function AccessOverview({
  items,
  permissions,
  paused,
  api = {},
  showBreakdown = false,
}: {
  items: readonly PermissionItem[];
  permissions: Permissions;
  paused: boolean;
  api?: Partial<Record<PartId, Access>>;
  showBreakdown?: boolean;
}) {
  const services = items
    .filter((item) => item.isAvailable !== false)
    .map((item) => accessFor(item, permissions, api[item.id]));
  const reads = (setting: "allow" | "ask") =>
    services
      .filter((service) => service.read[setting] > 0)
      .map(({ label }) => label)
      .join(", ");
  const allowed = writeWords(services, "allow");
  const asked = writeWords(services, "ask");
  const totals = services.reduce(
    (sum, { posture }) => ({
      allow: sum.allow + posture.allow,
      ask: sum.ask + posture.ask,
      off: sum.off + posture.off,
    }),
    { allow: 0, ask: 0, off: 0 },
  );
  return (
    <>
      {paused && <p className={styles.saved}>Saved access when resumed</p>}
      <Posture counts={totals} compact />
      <details className={styles.breakdown} open={showBreakdown}>
        <summary>
          Access breakdown
          {totals.allow > 0 && allowed
            ? " · Writes allowed without asking"
            : ""}
        </summary>
        <dl className={styles.summary}>
          <div>
            <dt>Read without asking</dt>
            <dd>{reads("allow") || "None"}</dd>
          </div>
          {reads("ask") && (
            <div>
              <dt>Reads ask first</dt>
              <dd>{reads("ask")}</dd>
            </div>
          )}
          {allowed || asked ? (
            <>
              <div>
                <dt>Writes ask first</dt>
                <dd>{asked || "None"}</dd>
              </div>
              <div>
                <dt>Write without asking</dt>
                <dd className={allowed ? styles.unapproved : undefined}>
                  {allowed || "None"}
                </dd>
              </div>
            </>
          ) : (
            <div>
              <dt>Writes</dt>
              <dd>All off</dd>
            </div>
          )}
        </dl>
      </details>
    </>
  );
}
