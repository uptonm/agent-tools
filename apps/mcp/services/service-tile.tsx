import { AppIconTile } from "@agent-tools/design-kit";
import type { Service } from "@agent-tools/internal";

/**
 * A service's logo on the kit's tile. It's always next to the service's name,
 * so screen readers skip it.
 */
export function ServiceTile({
  service,
  size,
}: {
  service: Service;
  /** In pixels. */
  size: number;
}) {
  return (
    <span aria-hidden style={{ display: "inline-flex" }}>
      <AppIconTile name={service} src={logoOf(service)} size={size} />
    </span>
  );
}

export const logoOf = (service: Service) => `/logos/${service}.svg`;
