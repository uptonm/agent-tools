import type { ApiConfig } from "@agent-tools/internal/api";

const signIns = new Set([
  "MusicServices/GetSessionId",
  "QPlay/QPlayAuth",
  "SystemProperties/AddAccountX",
  "SystemProperties/AddOAuthAccountX",
  "SystemProperties/EditAccountMd",
  "SystemProperties/EditAccountPasswordX",
  "SystemProperties/GetWebCode",
  "SystemProperties/ProvisionCredentialedTrialAccountX",
  "SystemProperties/RefreshAccountCredentialsX",
  "SystemProperties/RemoveAccount",
  "SystemProperties/ReplaceAccountX",
  "SystemProperties/ResetThirdPartyCredentials",
  "SystemProperties/SetAccountNicknameX",
  "ZoneGroupTopology/RegisterMobileDevice",
]);

const covered = new Map([
  [
    "AVTransport/GetMediaInfo",
    "Already queried by sonos_notify and sonos_add_to_queue.",
  ],
  [
    "GroupRenderingControl/GetGroupMute",
    "Already queried by sonos_set_group_mute.",
  ],
]);

export const never: ApiConfig["never"] = ({ path }) => {
  const action = path.slice("/soap/".length);
  if (signIns.has(action))
    return "Changes a sign-in or returns a sign-in credential.";
  if (/^SystemProperties\/(?:GetString|SetString|Remove)$/.test(action)) {
    return "Can read or change arbitrary household properties, including sign-in data.";
  }
  return covered.get(action);
};
