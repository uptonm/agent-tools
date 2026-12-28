import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import { columnOf, partsOf } from "@agent-tools/internal";
import { renderToStaticMarkup } from "react-dom/server";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change, NOTHING, settingOf } from "../apps/mcp/access/permissions";
import {
  AgentPermissions,
  ConnectorPermissions,
} from "../apps/mcp/app/(modules)/agents/agent-permissions";
import { toolMatches } from "../apps/mcp/app/(modules)/agents/permission-words";
import {
  agentPermissionItems,
  connectorPermissionItems,
} from "../apps/mcp/app/(modules)/agents/permissions";
import { MODULES, NOTIFICATIONS } from "../apps/mcp/frame/modules";

const entries = connectors.map((connector) => ({
  connector,
  isConnected: true,
  hasSaved: true,
}));
const items = await agentPermissionItems(entries);
const agentId = "ab0a0000-0000-4000-8000-000000000001";
const rowsIn = (html: string) =>
  [...html.matchAll(/data-permission-tool="([^"]+)"/g)].map((row) => row[1]);

function expectIndividualEditor(html: string) {
  expect(html).not.toMatch(
    /from the api:|more from the api|more in \d+ groups/i,
  );
  expect(html).not.toContain("Tool results pages");
  expect(html).not.toContain("&amp;page=");
  expect(html).not.toContain("Edit group defaults");
  expect(html).not.toMatch(/name="(?:reads|writes):/);
  expect(html).not.toMatch(
    /(?:Reads|Writes) default|Keep these [0-9]+ off|Turn on these [0-9]+|Reset column overrides|>Reset all<|>All (?:reads|writes)</i,
  );
  expect(html).not.toContain('name="group"');
  for (const group of html.split('data-tool-group="').slice(1)) {
    const heading = group.slice(0, group.indexOf("</h4>"));
    expect(heading).toContain('aria-expanded="true"');
    expect(heading).not.toContain("disabled");
    expect(heading).toContain('data-access-meter=""');
    expect(heading).toContain("aria-describedby=");
  }
}

test("the connector and agent show the same tools and inherited group access", async () => {
  const entry = entries.find(
    ({ connector }) => connector.service === "cloudflare",
  );
  if (!entry) throw new Error("Cloudflare is missing.");
  const catalog = await connectorPermissionItems(entry);
  const item = items.find(({ id }) => id === "cloudflare");
  const tool = item?.tools.find((tool) => tool.fromApi);
  if (!item || !tool?.fromApi || !tool.groupLabel)
    throw new Error("No API group.");
  expect(catalog).toEqual([item]);
  const permissions = change(NOTHING, {
    group: tool.fromApi.group,
    setting: {
      reads: "ask",
      writes: "ask",
      upTo: item.apiVersion ?? tool.fromApi.since,
    },
  });
  const connector = renderToStaticMarkup(
    <ConnectorPermissions
      items={catalog}
      open={`${agentId}:${item.id}`}
      agents={[{ id: agentId, permissions, lead: null, title: "Example" }]}
    />,
  );
  expect(connector).toContain(`The ${item.tools.length} tools of Cloudflare`);
  expect(connector).not.toContain("still on");
  const agent = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={permissions}
      items={[item]}
      open={item.id}
    />,
  );
  const headings = (html: string) =>
    [...html.matchAll(/data-tool-group="([^"]+)"/g)].map((match) => match[1]);
  expect(headings(connector)).toEqual(headings(agent));
  expect(headings(connector)).toContain(tool.fromApi.group);
  for (const html of [connector, agent]) {
    expect(html.match(/data-access-meter=/g)).toHaveLength(
      headings(html).length + 1,
    );
    expect(html).not.toContain("data-access=");
    expect(html).not.toContain("<summary>");
    expect(html).toContain("Changes save immediately.");
    expect(rowsIn(html).sort()).toEqual(
      item.tools.map(({ name }) => name).sort(),
    );
    const inherited = html
      .split(`data-permission-tool="${tool.name}"`)[1]
      ?.split("data-permission-tool=")[0];
    expect(inherited).toContain('value="ask" role="radio" aria-checked="true"');
    expectIndividualEditor(html);
  }
  expect(agent).not.toContain("Search Cloudflare tools");
  expect(agent).toContain("Find a tool or service");
  expect(connector).toContain("Search Cloudflare tools");
  expect(toolMatches(item, tool, [tool.groupLabel.toLowerCase()])).toBe(true);
});

test.each(connectors)(
  "opening $service shows every standard and API tool in its column without searching",
  async (connector) => {
    const api = await loadApi(connector);
    const expected = [...connector.tools, ...(api?.tools ?? [])];
    const rows = [];
    for (const item of items.filter(
      ({ service }) => service === connector.service,
    )) {
      const part = partsOf(connector).find(({ id }) => id === item.id);
      if (!part) throw new Error(`Missing part ${item.id}.`);
      const tools = [
        ...part.tools,
        ...(api?.tools.filter((tool) =>
          tool.fromApi?.group.startsWith(`${part.id}/`),
        ) ?? []),
      ];
      const permissions = change(
        NOTHING,
        { part: part.id, column: "reads", setting: "allow" },
        { part: part.id, column: "writes", setting: "ask" },
      );
      const html = renderToStaticMarkup(
        <AgentPermissions
          agentId={agentId}
          permissions={permissions}
          items={[item]}
          open={item.id}
        />,
      );
      expectIndividualEditor(html);
      rows.push(...rowsIn(html));
      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      for (const [column, label] of [
        ["reads", "Reads"],
        ["writes", "Writes"],
      ] as const) {
        const rendered = [];
        for (const section of html
          .split(`data-permission-column="${column}">`)
          .slice(1)) {
          const body = section.slice(0, section.indexOf("</section>"));
          const names = rowsIn(body);
          expect(body).toContain(
            `<h4>${label} <span>${names.length}</span></h4>`,
          );
          rendered.push(...names);
          for (const row of body.split('data-permission-tool="').slice(1)) {
            const name = row.slice(0, row.indexOf('"'));
            const tool = byName.get(name);
            if (!tool) throw new Error(`Unknown tool ${name}.`);
            const setting = settingOf(permissions, part.id, column, tool);
            const options =
              tool.fromApi?.mostIs === "ask" || tool.mostIs === "ask"
                ? ["off", "ask"]
                : ["off", "ask", "allow"];
            const radios = [
              ...row.matchAll(
                /value="(\w+)" role="radio" aria-checked="(true|false)"/g,
              ),
            ];
            expect(radios.map((match) => match[1])).toEqual(options);
            expect(
              radios
                .filter((match) => match[2] === "true")
                .map((match) => match[1]),
            ).toEqual([setting]);
            expect(row).toContain(
              tool.fromApi
                ? `name="tool" value="${name}"`
                : `name="tool:${name}"`,
            );
          }
        }
        expect(rendered.sort()).toEqual(
          tools
            .filter((tool) => columnOf(tool) === column)
            .map(({ name }) => name)
            .sort(),
        );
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
    expect(row).not.toContain("<details");
    expect(row).not.toContain(`>${name}<`);
    expectIndividualEditor(html);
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

test("an individual override resets to the inherited capped setting without editing the group", () => {
  const github = items.find(({ id }) => id === "github");
  const tool = github?.tools.find((tool) => tool.fromApi?.mostIs === "ask");
  if (!github || !tool?.fromApi || !tool.groupLabel)
    throw new Error("No limited API group.");
  const { group, since } = tool.fromApi;
  const permissions = change(
    NOTHING,
    { group, setting: { reads: "allow", writes: "allow", upTo: since } },
    { tool: tool.name, since, setting: "off" },
  );
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={permissions}
      items={[{ ...github, tools: [tool] }]}
      open="github"
    />,
  );
  const forms = html.match(/<form[^>]*>.*?<\/form>/gs) ?? [];
  expectIndividualEditor(html);
  const individual = forms.filter((form) =>
    form.includes(`name="tool" value="${tool.name}"`),
  );
  expect(individual).toHaveLength(2);
  for (const form of individual) {
    expect(form).toContain(`name="agent" value="${agentId}"`);
    expect(form).toContain(`name="version" value="${github.apiVersion}"`);
    expect(form).not.toContain('value="allow"');
  }
  expect(individual.some((form) => form.includes('value="reset"'))).toBe(true);
  expect(
    individual.some((form) =>
      form.includes('value="off" role="radio" aria-checked="true"'),
    ),
  ).toBe(true);
  expect(html).toContain("Custom");
  const reset = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={change(permissions, {
        tool: tool.name,
        since,
        setting: undefined,
      })}
      items={[{ ...github, tools: [tool] }]}
      open="github"
    />,
  );
  expectIndividualEditor(reset);
  expect(reset).not.toContain('value="reset"');
  expect(reset).toContain('value="ask" role="radio" aria-checked="true"');
  expect(reset).not.toContain('value="allow" role="radio"');
});

test("a T3 Code tool link targets its row and keeps the rest of the catalog open", () => {
  const part = items.find(({ id }) => id === "t3-code");
  const tool = part?.tools.find((tool) => tool.fromApi);
  if (!part || !tool) throw new Error("The T3 Code API catalog is missing.");
  const html = renderToStaticMarkup(
    <AgentPermissions
      agentId={agentId}
      permissions={NOTHING}
      items={[part]}
      open={part.id}
      chosen={tool.name}
    />,
  );
  expect(html).toContain(`id="${tool.name}"`);
  expect(rowsIn(html).sort()).toEqual(
    part.tools.map(({ name }) => name).sort(),
  );
});

test("a search lists every matching service and opens only the first one", () => {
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
  expect(html.match(/<a [^>]*aria-expanded="true"/g)).toHaveLength(1);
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
  expect(html).not.toContain("1 API tool still on");
  expect(html).not.toContain("1 new API tool, off");
  // The folded service and its one group use the same effective access
  // calculation as the controls, including the newer tool's default Off.
  expect(html.match(/0 Allow, 1 Ask, 1 Off/g)).toHaveLength(2);
  expect(html.match(/data-setting="ask"/g)).toHaveLength(2);
  expect(html.match(/data-setting="off"/g)).toHaveLength(2);
  expect(html).toContain("New, off");
  expect(rowsIn(html)).toEqual([tool.name, newer.name]);
  const [existing, pending] = html.split('data-permission-tool="').slice(1);
  expect(existing).toContain('value="ask" role="radio" aria-checked="true"');
  expect(pending).toContain('value="off" role="radio" aria-checked="true"');
});

test("all-Off services and groups keep active controls and scoped accessible bars", () => {
  const github = items.find(({ id }) => id === "github");
  const standard = github?.tools.find(
    (tool) => !tool.fromApi && !tool.startsOff && tool.column === "reads",
  );
  const api = github?.tools.find((tool) => tool.fromApi);
  if (!github || !standard || !api)
    throw new Error("Expected standard and API tools");
  const subset = [{ ...github, tools: [standard, api] }];
  const draw = (permissions: typeof NOTHING, query = "") =>
    renderToStaticMarkup(
      <AgentPermissions
        agentId={agentId}
        items={subset}
        open="github"
        permissions={permissions}
        query={query}
      />,
    );
  const off = draw(NOTHING);
  expectIndividualEditor(off);
  expect(off).toContain("0 Allow, 0 Ask, 2 Off");
  expect(off.match(/0 Allow, 0 Ask, 1 Off/g)).toHaveLength(2);
  expect(off).toContain('aria-label="The 2 tools of GitHub"');
  expect(off).not.toContain("aria-disabled");
  const changed = change(NOTHING, { tool: standard.name, setting: "allow" });
  const on = draw(changed);
  expect(on).toContain("1 Allow, 0 Ask, 1 Off");
  expect(on).toContain("1 Allow, 0 Ask, 0 Off");
  expect(on).toContain("0 Allow, 0 Ask, 1 Off");
  const filtered = draw(changed, api.name);
  expectIndividualEditor(filtered);
  expect(filtered.match(/0 Allow, 0 Ask, 1 Off/g)).toHaveLength(2);
  expect(filtered).not.toContain('data-setting="allow"');
});

test("internal permissions follow the sidebar labels, icons and order while retaining service IDs", () => {
  const own = items.filter(({ group }) => group === "own");
  const destinations = [...MODULES, NOTIFICATIONS].filter(({ path }) =>
    [
      "/approvals",
      "/activity",
      "/usage",
      "/tasks",
      "/specs",
      "/rules",
      "/connectors",
      "/agents",
      "/home-connection",
      "/machines",
      "/notifications",
    ].includes(path),
  );
  expect(own.map(({ service }) => service)).toEqual([
    "approvals",
    "activity",
    "usage",
    "tasks",
    "specs",
    "rules",
    "connectors",
    "agents",
    "self",
    "home",
    "machines",
    "notifications",
    "messages",
    "queue",
  ]);
  expect(own.map(({ label, icon }) => ({ label, icon }))).toEqual([
    ...destinations.flatMap(({ path, label, icon }) => [
      { label, icon },
      ...(path === "/agents"
        ? [{ label: "Agent profile and access", icon }]
        : []),
      ...(path === "/notifications" ? [{ label: "Messages", icon }] : []),
    ]),
    { label: "Queue", icon: "checklist" },
  ]);
  for (const item of own) {
    expect(String(item.id)).toBe(item.service);
    expect(
      item.tools.every(({ name }) => name.startsWith(`${item.service}_`)),
    ).toBe(true);
  }
});

test("Graphite, artifact storage and local speech appear once under the services they support", () => {
  const graphite = items.filter(({ service }) => service === "graphite");
  expect(graphite).toHaveLength(1);
  expect(graphite[0]).toMatchObject({ group: "work", machineOnly: true });
  const speech = items.find(({ service }) => service === "tts");
  expect(speech).toMatchObject({
    id: "tts",
    group: "home",
    machineOnly: true,
    icon: "mic",
  });
  expect(speech?.tools.some((tool) => tool.name === "tts_play_speech")).toBe(
    true,
  );
  const artifacts = items.find(({ service }) => service === "artifacts");
  expect(artifacts).toMatchObject({
    id: "artifacts",
    group: "infrastructure",
    machineOnly: false,
    icon: "database",
  });
  expect(artifacts?.tools).toMatchObject([
    { name: "artifacts_list", column: "reads", startsOff: true },
    { name: "artifacts_get", column: "reads", startsOff: true },
    {
      name: "artifacts_share",
      column: "writes",
      startsOff: true,
      mostIs: "ask",
    },
    { name: "artifacts_revoke_share", column: "writes", startsOff: true },
    { name: "artifacts_provision_r2", startsOff: true, mostIs: "ask" },
  ]);
  const html = renderToStaticMarkup(
    <AgentPermissions agentId={agentId} permissions={NOTHING} items={items} />,
  );
  const section = (label: string) =>
    html.split(`<h3>${label}</h3>`)[1]?.split("</section>")[0];
  expect(section("Work")?.match(/>Graphite</g)).toHaveLength(1);
  expect(section("Infrastructure")?.match(/>Artifact storage</g)).toHaveLength(
    1,
  );
  expect(section("Home and media")?.match(/>Text to speech</g)).toHaveLength(1);
  for (const name of ["Graphite", "Artifact storage", "Text to speech"]) {
    expect(section("Agent Tools")).not.toContain(`>${name}<`);
    expect(html.split(`>${name}<`)).toHaveLength(2);
  }
});

test("older API links keep their group and search filters with individual controls only", async () => {
  const { ApiToolsView } = await import(
    "../apps/mcp/app/(modules)/agents/api-tools/view"
  );
  const connector = connectors.find((item) => item.service === "t3-code");
  const loaded = connector && (await loadApi(connector));
  const first = loaded?.api.calls[0];
  if (!loaded || !first) throw new Error("Missing T3 Code catalog.");
  for (const wanted of [{}, { group: first.group }, { q: first.name }]) {
    const html = renderToStaticMarkup(
      <ApiToolsView
        agent={agentId}
        agentName="Example"
        returnsTo="https://example.org"
        loaded={loaded}
        permissions={NOTHING}
        wanted={wanted}
      />,
    );
    expect(html).not.toMatch(
      /Selected groups|Apply settings|Group defaults|name="column"|Keep these|name="(?:reads|writes):/,
    );
    const expected = loaded.api.calls.filter(
      (call) =>
        (!wanted.group || call.group === wanted.group) &&
        (!wanted.q || call.name.includes(wanted.q)),
    );
    expect(rowsIn(html).sort()).toEqual(
      expected.map((call) => call.name).sort(),
    );
  }
});
