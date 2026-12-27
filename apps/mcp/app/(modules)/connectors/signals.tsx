import { Badge } from "@agent-tools/design-kit";
import type { ConnectorGrant } from "@agent-tools/internal";
import type { ReactNode } from "react";
import { agoAfter } from "../../../server/time";
import { count } from "../../../texts/hidden";
import styles from "./connected.module.css";

export function Coverage({ grants }: { grants: readonly ConnectorGrant[] }) {
  if (grants.length === 0) return null;
  const verified = grants.filter(({ granted }) => granted).length;
  return (
    <span
      className={styles.coverage}
      role="img"
      aria-label={`${verified} of ${count(grants.length, "required grant")} verified`}
    >
      <span
        className={styles.meter}
        aria-hidden="true"
        data-partial={verified < grants.length}
      >
        <span style={{ width: `${(verified / grants.length) * 100}%` }} />
      </span>
      <span aria-hidden="true">
        {verified}/{grants.length}
      </span>
    </span>
  );
}

export function StateBadge({
  tone,
  children,
}: {
  tone: "danger" | "warning";
  children: ReactNode;
}) {
  return (
    <span className={styles.stateBadge} data-tone={tone}>
      <Badge tone={tone}>{children}</Badge>
    </span>
  );
}

export const timeText = (at: Date | undefined) => (at ? agoAfter(at) : "—");
