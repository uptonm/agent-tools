import { Badge, Card } from "@agent-tools/design-kit";
import type { Connector, Level, Part } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { GROUPS } from "../../../services/groups";
import { ServiceTile } from "../../../services/service-tile";
import styles from "./level-rows.module.css";
import { LEVELS } from "./level-words";

/** What gets a level of its own, as the page shows it. */
export interface LevelItem
  extends Pick<Part, "id" | "label">,
    Pick<Connector, "service" | "group"> {
  /** What to know about it before choosing. */
  readonly notes: readonly string[];
}

/** What each level means. */
export const Legend = () => (
  <dl className={styles.legend}>
    {LEVELS.map(({ value, label, about }) => (
      <div key={value}>
        <dt>{label}</dt> <dd>{about}</dd>
      </div>
    ))}
  </dl>
);

/** Every connector with its level, one line each, below the kind of thing it is. */
export const LevelRows = ({
  items,
  children: rowFor,
}: {
  items: readonly LevelItem[];
  children: (item: LevelItem) => ReactNode;
}) => (
  <Card flush>
    {Object.entries(GROUPS)
      .map(([group, title]) => ({
        title,
        members: items.filter((item) => item.group === group),
      }))
      .filter(({ members }) => members.length > 0)
      .map(({ title, members }) => (
        <section key={title} className={styles.group}>
          <h3>{title}</h3>
          {members.map(rowFor)}
        </section>
      ))}
  </Card>
);

export function LevelRow({
  item: { service, label, notes },
  labelId,
  level,
  whyNew,
  changed,
  children,
}: {
  item: LevelItem;
  labelId?: string;
  level: Level;
  /** Why it's off, for one that came later than the rest. */
  whyNew?: string | undefined;
  /** What it was, or would be, without the owner's change. */
  changed?: string | undefined;
  /** The choice. */
  children: ReactNode;
}) {
  const about = [...(whyNew ? [whyNew] : []), ...notes].join(". ");
  return (
    <div className={`${styles.row} ${level === "off" ? styles.off : ""}`}>
      <ServiceTile service={service} size={24} />
      <div className={styles.name}>
        <span id={labelId}>{label}</span>
        {whyNew && <Badge tone="info">New</Badge>}
      </div>
      {(changed || about) && (
        <div className={styles.note}>
          {changed && <b>{changed}</b>} {about}
        </div>
      )}
      <div className={styles.choice}>{children}</div>
    </div>
  );
}
