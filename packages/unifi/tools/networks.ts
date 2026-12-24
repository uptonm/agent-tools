import { networks } from "../operations/collections/network";
import {
  listReservations,
  reservations,
} from "../operations/collections/reservation";
import { listWlans, wlans } from "../operations/collections/wlan";
import { getTool, listTool } from "./collection-tools";

export const networkTools = [
  listTool(networks, {
    name: "unifi_list_networks",
    description:
      "List UniFi networks and VLANs with their subnet and DHCP range.",
  }),
  getTool(networks, {
    name: "unifi_get_network",
    description:
      "Get every setting of one UniFi network or VLAN. Passwords and keys show as [hidden].",
    help: "Its exact name or ID, its VLAN number, or a part of the name that only it has.",
  }),
  listTool(wlans, {
    name: "unifi_list_wlans",
    description:
      "List UniFi Wi-Fi networks (SSIDs) with their security and the VLAN they lead to.",
    list: listWlans,
  }),
  getTool(wlans, {
    name: "unifi_get_wlan",
    description:
      "Get every setting of one UniFi Wi-Fi network (SSID). Its password shows as [hidden].",
  }),
];

export const reservationTools = [
  listTool(reservations, {
    name: "unifi_list_reservations",
    description:
      "List fixed IP addresses (DHCP reservations) in UniFi with their network and VLAN.",
    list: listReservations,
  }),
  getTool(reservations, {
    name: "unifi_get_reservation",
    description: "Get everything UniFi has on one fixed IP reservation.",
    help: "Its MAC address, fixed IP address, exact name or hostname, or a part of the name that only it has.",
  }),
];
