import { type ServedConnector, ToolError } from "@agent-tools/internal";
import { connect } from "./connect";
import { checkStatus } from "./operations/status";
import { isBeszel, logIn, renew } from "./session";
import { signIn } from "./sign-in";
import { addSystemTool } from "./tools/add-system";
import { createAlertTool } from "./tools/create-alert";
import { createQuietHoursTool } from "./tools/create-quiet-hours";
import { deleteAlertTool } from "./tools/delete-alert";
import { deleteQuietHoursTool } from "./tools/delete-quiet-hours";
import { deleteSystemTool } from "./tools/delete-system";
import { getContainerTool } from "./tools/get-container";
import { getContainerLogsTool } from "./tools/get-container-logs";
import { getContainerMetricsTool } from "./tools/get-container-metrics";
import { getDiskHealthTool } from "./tools/get-disk-health";
import { getMetricsTool } from "./tools/get-metrics";
import { getOverviewTool } from "./tools/get-overview";
import { getSystemTool } from "./tools/get-system";
import { listAlertHistoryTool } from "./tools/list-alert-history";
import { listAlertsTool } from "./tools/list-alerts";
import { listContainersTool } from "./tools/list-containers";
import { listQuietHoursTool } from "./tools/list-quiet-hours";
import { listSystemsTool } from "./tools/list-systems";
import { pauseSystemTool } from "./tools/pause-system";
import { renameSystemTool } from "./tools/rename-system";
import { resumeSystemTool } from "./tools/resume-system";
import { updateAlertTool } from "./tools/update-alert";

export const served: ServedConnector = {
  service: "beszel",
  find: { addressOn: (host) => `http://${host}:8090`, isAt: isBeszel },
  homeApi: {
    device: ({ address = "", acceptSelfSigned }) => ({
      label: "Beszel",
      address,
      acceptSelfSigned,
    }),
    isAt: isBeszel,
    pathOf: (path) => path,
    async headers({ accessToken, email, password }, device, signal) {
      if (accessToken) {
        const renewed = await renew(device, accessToken, signal);
        return { authorization: renewed.accessToken };
      }
      if (email && password) {
        return {
          authorization: await logIn(device, { email, password }, signal),
        };
      }
      throw new ToolError(
        "missing_key",
        "Beszel isn't connected. Sign in on the Connectors page.",
      );
    },
  },
  tools: [
    getOverviewTool,
    listSystemsTool,
    getSystemTool,
    getMetricsTool,
    getDiskHealthTool,
    listContainersTool,
    getContainerTool,
    getContainerMetricsTool,
    getContainerLogsTool,
    listAlertsTool,
    listAlertHistoryTool,
    createAlertTool,
    updateAlertTool,
    deleteAlertTool,
    listQuietHoursTool,
    createQuietHoursTool,
    deleteQuietHoursTool,
    addSystemTool,
    renameSystemTool,
    pauseSystemTool,
    resumeSystemTool,
    deleteSystemTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
  signIn,
};
