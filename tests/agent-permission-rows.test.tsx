import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import { columnOf } from "@agent-tools/internal";
import { renderToStaticMarkup } from "react-dom/server";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { AgentPermissions } from "../apps/mcp/app/(modules)/agents/agent-permissions";
import { toolMatches } from "../apps/mcp/app/(modules)/agents/permission-words";
import { agentPermissionItems } from "../apps/mcp/app/(modules)/agents/permissions";

const entries = connectors.map((connector) => ({
  connector,
  isConnected: true,
  hasSaved: true,
}));
const items = await agentPermissionItems(entries);
const agentId = "ab0a0000-0000-4000-8000-000000000001";
const rowsIn = (html: string) =>
  [...html.matchAll(/data-permission-tool="([^"]+)"/g)].map((row) => row[1]);

test.each(connectors)(
  "all catalog rows and counts agree for $service",
  async (connector) => {
    const api = await loadApi(connector);
    const expected = [...connector.tools, ...(api?.tools ?? [])];
    const rows = [];
    for (const item of items.filter(
      ({ service }) => service === connector.service,
    )) {
      const pages: string[] = [];
      // Follow the real Next links. Any row missed or repeated by paging fails below.
      for (let page = 1; page <= expected.length + 1; page += 1) {
        const html = renderToStaticMarkup(
          <AgentPermissions
            agentId={agentId}
            permissions={NOTHING}
            items={[item]}
            open={item.id}
            catalogPage={page}
          />,
        );
        expect(html).not.toMatch(
          /from the api:|more from the api|more in \d+ groups/i,
        );
        expect(html.match(/aria-expanded=/g)).toHaveLength(1);
        pages.push(html);
        const next = html.match(
          /href="[^"]+&amp;page=(\d+)"[^>]*>Next<\/a>/,
        )?.[1];
        if (!next) break;
        expect(Number(next)).toBe(page + 1);
      }
      const names = pages.flatMap(rowsIn);
      rows.push(...names);
      for (const [column, label] of [
        ["reads", "Reads"],
        ["writes", "Writes"],
      ] as const) {
        const count = expected.filter(
          (tool) => names.includes(tool.name) && columnOf(tool) === column,
        ).length;
        for (const html of pages) {
          if (count)
            expect(html).toContain(
              `data-permission-column="${column}"><h4>${label} <span>${count}</span></h4>`,
            );
        }
      }
      for (const tool of item.tools) {
        expect(toolMatches(item, tool, [tool.name])).toBe(true);
      }
    }
    expect(rows.sort()).toEqual(expected.map(({ name }) => name).sort());
  },
);

test.each([
  ["github create issue", "github_create_issue"],
  ["builds delete artifact", "github_api_actions_delete_artifact"],
  ["github_api_actions_delete_artifact", "github_api_actions_delete_artifact"],
])(
  "search %s shows the tool on the agent's page with its own choices",
  (query, name) => {
    const html = renderToStaticMarkup(
      <AgentPermissions
        agentId={agentId}
        permissions={NOTHING}
        items={items}
        query={query}
      />,
    );
    const row = html
      .split(`data-permission-tool="${name}"`)[1]
      ?.split("data-permission-tool=")[0];
    expect(row).toBeDefined();
    for (const setting of ["off", "ask", "allow"]) {
      expect(row).toContain(
        `value="${setting}" role="radio" aria-checked="${setting === "off"}"`,
      );
    }
  },
);

test("flattened API rows still use the saved group, version, and Ask cap", async () => {
  const github = (await Promise.all(connectors.map(loadApi))).find(
    (api) => api?.toolbox.service === "github",
  );
  const tool = github?.tools.find((tool) => tool.fromApi?.mostIs === "ask");
  if (!tool?.fromApi) throw new Error("The GitHub Ask-only tool is missing.");
  const { group, since } = tool.fromApi;
  const permissions = change(
    NOTHING,
    { group, setting: { reads: "allow", writes: "allow", upTo: since } },
    { tool: tool.name, since: since + 1, setting: "off" },
  );
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={permissions}
      items={items}
      query={tool.name}
    />,
  );
  expect(rowsIn(html)).toEqual([tool.name]);
  expect(html).toContain('value="off" role="radio" aria-checked="true"');
  expect(html).toContain('value="ask" role="radio" aria-checked="false"');
  expect(html).not.toContain('value="allow" role="radio"');
});

test("a tool link opens the page that contains it in a large catalog", () => {
  const part = items.find(({ id }) => id === "cloudflare");
  const tool = part?.tools.at(-1);
  if (!part || !tool) throw new Error("The Cloudflare catalog is missing.");
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={NOTHING}
      items={[part]}
      open={part.id}
      chosen={tool.name}
    />,
  );
  expect(rowsIn(html)).toContain(tool.name);
});

test("a search lists every matching service with only one open", () => {
  const names = ["github_list_issues", "linear_list_issues"];
  const matching = items
    .map((item) => ({
      ...item,
      tools: item.tools.filter(({ name }) => names.includes(name)),
    }))
    .filter(({ tools }) => tools.length > 0);
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={NOTHING}
      items={matching}
      query="issues"
    />,
  );
  expect(html).toContain('data-permission-part="github"');
  expect(html).toContain('data-permission-part="linear"');
  expect(html).toContain("2 tools</p>");
  expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  expect(rowsIn(html)).toHaveLength(1);
});

test("a broken API catalog keeps individual permissions visible and names what could not load", async () => {
  const github = connectors.find(({ service }) => service === "github");
  if (!github) throw new Error("GitHub is missing.");
  const available = await agentPermissionItems(
    entries.map((entry) =>
      entry.connector === github
        ? {
            ...entry,
            connector: {
              ...github,
              api: async () => {
                throw new Error("Could not load the fake catalog.");
              },
            },
          }
        : entry,
    ),
  );
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={NOTHING}
      items={available}
      open="github"
    />,
  );
  expect(html).toContain("API tools could not load");
  expect(html).toContain('aria-label="The available tools of GitHub"');
  expect(rowsIn(html).sort()).toEqual(
    github.tools.map(({ name }) => name).sort(),
  );
  expect(
    available
      .find(({ service }) => service === "spotify")
      ?.tools.some((tool) => tool.fromApi),
  ).toBe(true);
});

test("the service identifies an API tool still on and a new version still off", () => {
  const github = items.find(({ id }) => id === "github");
  const tool = github?.tools.find(
    ({ name }) => name === "github_api_actions_delete_artifact",
  );
  if (!github || !tool?.fromApi)
    throw new Error("The GitHub Builds tool is missing.");
  const { group, since } = tool.fromApi;
  const newer = {
    ...tool,
    name: "github_api_example_new_tool",
    fromApi: { ...tool.fromApi, since: since + 1 },
  };
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={change(NOTHING, {
        group,
        setting: { reads: "off", writes: "ask", upTo: since },
      })}
      items={[{ ...github, tools: [tool, newer] }]}
      open="github"
    />,
  );
  expect(html).toContain("1 API tool still on");
  expect(html).toContain("1 new API tool, off");
  expect(html).toContain("New, off");
  expect(rowsIn(html)).toEqual([tool.name, newer.name]);
});
