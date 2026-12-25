import { AppIconTile } from "@agent-tools/design-kit";
import type { OwnPart, Service } from "@agent-tools/internal";

/**
 * A service's logo on the kit's tile. A part of Agent Tools itself has no
 * logo, so it comes with one of the kit's icons. It's always next to the name,
 * so screen readers skip it.
 */
export function ServiceTile({
  service,
  icon,
  size,
}: {
  service: Service | OwnPart;
  /** Only for a part of Agent Tools itself: see `ToolboxTile`. */
  icon?: string | undefined;
  /** In pixels. */
  size: number;
}) {
  return (
    <span aria-hidden style={{ display: "inline-flex" }}>
      {icon ? (
        <AppIconTile name={service} icon={icon} size={size} />
      ) : (
        <AppIconTile name={service} src={logoOf(service)} size={size} />
      )}
    </span>
  );
}

export const logoOf = (service: Service | OwnPart) => `/logos/${service}.svg`;
