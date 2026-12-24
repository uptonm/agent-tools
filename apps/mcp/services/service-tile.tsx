import type { Service } from "@agent-tools/internal";
import type { CSSProperties } from "react";
import styles from "./service-tile.module.css";

/**
 * A service's logo from public/logos, in one color on a plain tile. It's always
 * next to the service's name, so screen readers skip it.
 */
export function ServiceTile({
  service,
  size = 36,
}: {
  service: Service;
  size?: number;
}) {
  const style = {
    "--size": `${size}px`,
    "--logo": `url("/logos/${service}.svg")`,
  } as CSSProperties;
  return <span className={styles.tile} style={style} aria-hidden />;
}
