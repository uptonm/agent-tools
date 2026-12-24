import type { ServedConnector } from "@agent-tools/internal";
import { isHomeAssistant } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/config";
import { signIn } from "./sign-in";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "assistant",
  find: { addressOn: (host) => `http://${host}:8123`, isAt: isHomeAssistant },
  tools,
  status: async (context) => checkStatus(await connect(context)),
  signIn,
};
