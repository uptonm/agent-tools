import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/linear/linear/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  writeGets: [
    {
      method: "GET",
      path: "/query/pushSubscriptionTest",
      reason: "Queues a test notification for the signed-in user.",
    },
  ],
};
