import type { Connector } from "@agent-tools/internal";
import { fields, readCredentials } from "./connect";
import { checkStatus } from "./operations/status";
import { signIn } from "./sign-in";
import { calendarTools } from "./tools/calendar";
import { driveTools } from "./tools/drive";
import { gmailTools } from "./tools/gmail";

export const google: Connector = {
  service: "google",
  label: "Google",
  runsOn: "hosted",
  fields,
  signIn,
  tools: [...gmailTools, ...calendarTools, ...driveTools],
  status: async (context) => checkStatus(await readCredentials(context)),
};
