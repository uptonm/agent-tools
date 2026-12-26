import type { OwnPart, Service } from "@agent-tools/internal";
import { machineToolboxes, ownToolboxes } from "../toolboxes";
import { ServiceTile } from "./service-tile";

/** The icon of a part of Agent Tools itself. Undefined for a service, which has a logo. */
export const iconOf = (service: Service | OwnPart): string | undefined =>
  [...ownToolboxes, ...machineToolboxes].find(
    (each) => each.service === service,
  )?.icon;

/**
 * The picture of whatever a tool belongs to. Not for a client component: that
 * one gets the icon with its data, because this knows every tool.
 */
export const ToolboxTile = ({
  service,
  size,
}: {
  service: Service | OwnPart;
  /** In pixels. */
  size: number;
}) => <ServiceTile service={service} icon={iconOf(service)} size={size} />;
