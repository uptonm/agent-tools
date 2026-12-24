import { expect } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import type { Pool } from "pg";
import type { createClients } from "./clients";
import type { ConnectorCase } from "./connector-cases";
import { OWNER } from "./fake-clerk";

/** Calls every tool of a connector through the compiled CLI and MCP, and looks for leaks. */
export async function checkConnectorCase(
  clients: Awaited<ReturnType<typeof createClients>>,
  database: Pool,
  { service, fields, secrets, privateText = [], calls }: ConnectorCase,
): Promise<void> {
  const { callMcp, createBrowser, createSignedInMachine } = clients;
  const connector = connectors.find((each) => each.service === service);
  const names = connector?.tools.map(({ name }) => name);
  expect(Object.keys(calls).toSorted()).toEqual(names?.toSorted() ?? []);

  const machine = await createSignedInMachine();
  const token = await machine.token();
  await createBrowser(OWNER).submit(
    "/connectors",
    `value="${service}"`,
    fields,
  );
  const seen: string[] = [];

  for (const [name, input] of Object.entries(calls)) {
    const [, ...action] = name.split("_");
    const flags = Object.entries(input).flatMap(([key, value]) => {
      const flag = `--${key.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}`;
      // With =, because a value may start with a dash.
      return value === true ? [flag] : [`${flag}=${value}`];
    });
    const command = [service, action.join("-"), ...flags];
    const tool = connector?.tools.find((each) => each.name === name);
    const isRead = tool?.effect === "read";
    if (!isRead) {
      const refused = await machine.run(...command);
      expect(refused.stderr).toStartWith("confirmation_required:");
      const { text } = await callMcp(token, name, input);
      expect(`${text}\n`).toBe(refused.stderr);
      command.push("--confirm");
    }
    if (tool?.returnsFile) command.push("--out", join(machine.home, name));
    const viaCli = await machine.run(...command);
    expect({ name, stderr: viaCli.stderr }).toEqual({ name, stderr: "" });
    const confirmed = isRead ? input : { ...input, confirm: true };
    const viaMcp = await callMcp(token, name, confirmed);
    expect(viaMcp.isError).toBe(false);
    if (tool?.returnsFile) {
      const bytes = await readFile(JSON.parse(viaCli.stdout).path);
      expect(viaMcp.content[1]).toMatchObject({
        type: "image",
        data: bytes.toString("base64"),
      });
      continue;
    }
    const [fromMcp, fromCli] = [viaMcp.text, viaCli.stdout].map((text) =>
      JSON.parse(text),
    );
    // A change happens twice, so only its shape is the same.
    if (isRead) expect(fromMcp).toEqual(fromCli);
    else expect(Object.keys(fromMcp)).toEqual(Object.keys(fromCli));
    seen.push(viaCli.stdout);
  }

  const { stdout } = await machine.run("status");
  const statuses: { service: string }[] = JSON.parse(stdout);
  expect(statuses.find((each) => each.service === service)).toMatchObject({
    status: { ok: true },
  });

  const page = await createBrowser(OWNER).open("/connectors");
  seen.push(stdout, await page.text());
  const { rows } = await database.query(
    "select activity::text as row from activity union all select connector_fields::text from connector_fields",
  );
  const stored = rows.map(({ row }) => row).join("\n");
  for (const text of privateText) expect(stored).not.toContain(text);
  seen.push(stored);
  for (const secret of secrets) expect(seen.join("\n")).not.toContain(secret);
}
