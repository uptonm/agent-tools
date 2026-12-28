import { type Connector, ToolError } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { deleteTestUserTool } from "./tools/delete-test-user";
import { getSignInTool } from "./tools/get-sign-in";
import { getUserTool } from "./tools/get-user";
import { listSignInsTool } from "./tools/list-sign-ins";
import { listUsersTool } from "./tools/list-users";

export const clerk: Connector = {
  service: "clerk",
  label: "Clerk",
  about: "Development test users, sign-ins, failures and sign-ups",
  cardText: "Test users and sign-ins.",
  group: "infrastructure",
  abilities: {
    look: [
      "See who signed up in Development",
      "Read sign-in steps and failures",
    ],
    change: ["Delete test users in Development"],
  },
  runsOn: "hosted",
  access: "off",
  readsShow: "who signed up, with their addresses",
  fields,
  keyPage: {
    open: "https://dashboard.clerk.com/~/api-keys",
    steps: [
      "Choose your app and Development.",
      "Add a secret key named Agent Tools.",
      "Copy it now. Clerk shows it only once.",
    ],
    bringsBack: ["developmentKey"],
  },
  tools: [
    listUsersTool,
    getUserTool,
    listSignInsTool,
    getSignInTool,
    deleteTestUserTool,
  ],
  async status(context) {
    const { client } = await connect(context);
    const [domains, count] = await Promise.all([
      client.domains(),
      client.count(),
    ]);
    const domain = domains.data.find((d) => !d.is_satellite);
    if (!domain)
      throw new ToolError("upstream", "Clerk returned no primary domain.");
    return { Development: domain.name, users: String(count.total_count) };
  },
};
