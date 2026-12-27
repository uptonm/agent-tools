import { expect, test } from "bun:test";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { LocalConnectors } from "../apps/mcp/app/(modules)/home-connection/devices";
import { SetupPage } from "../apps/mcp/app/(modules)/home-connection/setup-page";
import {
  MachineDirectory,
  type MachineEntry,
} from "../apps/mcp/app/(modules)/machines/directory";
import { GuardForm } from "../apps/mcp/app/(modules)/machines/one/guard/guard-form";

import { Resources } from "../apps/mcp/app/(modules)/machines/resources";

const { SearchParamsContext } = await import(
  Bun.resolveSync(
    "next/dist/shared/lib/hooks-client-context.shared-runtime",
    join(import.meta.dir, "../apps/mcp"),
  )
);

const machines: MachineEntry[] = [
  {
    type: "worker",
    name: "First",
    system: "Linux",
    group: "Accepting work",
    status: "Accepting work",
    row: <p key="one">Running one</p>,
  },
  {
    type: "worker",
    name: "Second",
    system: "Mac",
    group: "Cordoned and draining",
    status: "Cordoned",
    row: <p key="two">Running two</p>,
  },
  {
    type: "signedIn",
    name: "Third",
    system: "Linux",
    group: "Other signed-in machines",
    status: "Guarded",
    row: <p key="three">Signed in locally</p>,
  },
  {
    type: "revoked",
    name: "Fourth",
    system: "Mac",
    group: "Revoked",
    status: "Revoked",
    row: <p key="four">Inactive machine</p>,
  },
];

function directory(query: string, entries = machines) {
  return renderToStaticMarkup(
    <SearchParamsContext.Provider value={new URLSearchParams(query)}>
      <MachineDirectory
        entries={entries}
        summary={<p>Fleet-wide warning</p>}
        add={<p>Add a machine</p>}
        glossary={<p>What the words mean</p>}
      />
    </SearchParamsContext.Provider>,
  );
}

test("machine filters preserve fleet notices, suppress empty groups and expose matching sign-ins", () => {
  const filtered = directory("system=linux&notName=First");
  expect(filtered).toContain("Fleet-wide warning");
  expect(filtered).toContain("Search machines");
  expect(filtered).not.toContain("Running one");
  expect(filtered).not.toContain("Accepting work");
  expect(filtered).not.toContain("Running two");
  expect(filtered).toContain("Signed in locally");
  expect(filtered).toMatch(
    /<details[^>]*open[^>]*><summary>Other signed-in machines/,
  );
  expect(filtered).not.toContain("Inactive machine");
  expect(directory("status=cordoned&type=worker")).toContain("Running two");
  expect(directory("q=Fourth")).toMatch(
    /<details[^>]*open[^>]*><summary>Revoked/,
  );
  const empty = directory("q=Missing");
  expect(empty).toContain("No machines match your search.");
  expect(empty).toContain("Add a machine");
  expect(empty).toContain("Fleet-wide warning");
  expect(directory("", [])).not.toContain("Search machines");
});

test("guarding an existing Unnamed keeps its ids, warning and cancellation link", () => {
  const markup = renderToStaticMarkup(
    <GuardForm
      name="alpha"
      machineIds={["one", "two"]}
      joins="existing"
      back="/machines/one?name=alpha"
      items={[]}
      presets={[]}
      about={<p>Owner warning</p>}
    />,
  );
  expect(markup).toContain("data-flat-workspace");
  expect(markup).toContain("Owner warning");
  expect(markup).toContain('href="/machines/one?name=alpha"');
  for (const id of ["one", "two"])
    expect(markup).toContain(`name="machine" value="${id}"`);
  expect(markup).toContain('name="joins" value="existing"');
  expect(markup).toContain("Count as Unnamed");
});

test("Home Connection rows keep a single link, device status and response time", () => {
  const connector = connectors.find(({ runsOn }) => runsOn === "home-box");
  if (!connector) throw new Error("Missing local connector.");
  const markup = renderToStaticMarkup(
    <SetupPage>
      <LocalConnectors
        devices={[
          {
            connector,
            hasSaved: true,
            answering: true,
            unreachable: false,
            response: 23,
          },
        ]}
        online
      />
    </SetupPage>,
  );
  expect(markup).toContain("data-flat-workspace");
  expect(markup).toContain(connector.label);
  expect(markup).toContain("Answering");
  expect(markup).toContain("23 ms");
  expect(markup).toContain(`href="/connectors/${connector.service}"`);
  expect(markup).not.toContain(">Open<");
});

test("resource readings include a visible sample time without requiring hover", () => {
  const latest = {
    timestamp: new Date().toISOString(),
    memoryPct: 92,
    cpuPct: 50,
    diskPct: 33,
  };
  const markup = renderToStaticMarkup(<Resources readings={[latest]} />);
  expect(markup).toContain(">Sampled ");
  expect(markup).toContain("92%");
  expect(markup.match(/<meter /g)).toHaveLength(3);
});
