import * as profiles from "../operations/collections/profiles";
import { getTool, listTool } from "./collection-tools";

export const profileTools = [
  listTool(profiles.portProfiles, {
    name: "unifi_list_port_profiles",
    description: "List UniFi switch port profiles with their PoE mode.",
  }),
  getTool(profiles.portProfiles, {
    name: "unifi_get_port_profile",
    description: "Get every setting of one UniFi switch port profile.",
  }),
  listTool(profiles.wlanGroups, {
    name: "unifi_list_wlan_groups",
    description: "List UniFi groups of Wi-Fi networks.",
  }),
  getTool(profiles.wlanGroups, {
    name: "unifi_get_wlan_group",
    description: "Get every setting of one UniFi group of Wi-Fi networks.",
  }),
  listTool(profiles.userGroups, {
    name: "unifi_list_user_groups",
    description: "List UniFi user groups with their speed limits.",
  }),
  getTool(profiles.userGroups, {
    name: "unifi_get_user_group",
    description: "Get every setting of one UniFi user group.",
  }),
  listTool(profiles.radiusProfiles, {
    name: "unifi_list_radius_profiles",
    description: "List UniFi RADIUS profiles.",
  }),
  getTool(profiles.radiusProfiles, {
    name: "unifi_get_radius_profile",
    description:
      "Get every setting of one UniFi RADIUS profile. Its secrets show as [hidden].",
  }),
  listTool(profiles.radiusAccounts, {
    name: "unifi_list_radius_accounts",
    description: "List UniFi RADIUS user accounts.",
  }),
  getTool(profiles.radiusAccounts, {
    name: "unifi_get_radius_account",
    description:
      "Get one UniFi RADIUS user account. Its password shows as [hidden].",
  }),
  listTool(profiles.routes, {
    name: "unifi_list_routes",
    description: "List UniFi static routes.",
  }),
  getTool(profiles.routes, {
    name: "unifi_get_route",
    description: "Get every setting of one UniFi static route.",
  }),
  listTool(profiles.dynamicDns, {
    name: "unifi_list_dynamic_dns",
    description: "List UniFi dynamic DNS services and their hostnames.",
  }),
  listTool(profiles.settings, {
    name: "unifi_list_settings",
    description: "List the sections of UniFi's site settings, by key.",
  }),
  getTool(profiles.settings, {
    name: "unifi_get_settings",
    description:
      "Get one section of UniFi's site settings, such as mgmt. Passwords and keys show as [hidden].",
    help: "The section's key, or a part of it that only it has.",
  }),
];
