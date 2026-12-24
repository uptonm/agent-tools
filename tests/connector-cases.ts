import {
  FAKE_ENV_VALUE,
  FAKE_VERCEL_TEAM,
  FAKE_VERCEL_TOKEN,
} from "./fake-vercel";

interface ConnectorCase {
  service: string;
  /** What the user saves on the Connectors page. */
  fields: Record<string, string>;
  /** Must never come out of a tool, a page or the database. */
  secrets: string[];
  /** One good call for each tool, by name. */
  calls: Record<string, Record<string, string | number | boolean>>;
}

/** Run by hosted-app.test.ts, through both the compiled CLI and MCP. */
export const CONNECTOR_CASES: ConnectorCase[] = [
  {
    service: "vercel",
    fields: {
      token: FAKE_VERCEL_TOKEN,
      team: FAKE_VERCEL_TEAM,
      defaultProject: "site",
    },
    secrets: [FAKE_VERCEL_TOKEN, FAKE_ENV_VALUE],
    calls: {
      vercel_list_projects: { limit: 3 },
      vercel_get_project: { project: "site" },
      vercel_list_deployments: { project: "site", state: "error" },
      vercel_get_deployment: { deployment: "https://site-2.vercel.app/" },
      vercel_list_deployment_events: { deployment: "dpl_site2", limit: 2 },
      vercel_list_domains: { project: "site" },
      vercel_get_domain: { domain: "www.example.com" },
    },
  },
];
