import { expect, test } from "bun:test";
import { catalog } from "@agent-tools/catalog";
import {
  attempt,
  defineTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { readInputs } from "../apps/mcp/app/(modules)/approvals/inputs";
import type { SavedRequest } from "../apps/mcp/db/approvals";
import { CONNECTOR_CASES } from "./connector-cases";
import { HOME_LAB_CASES } from "./home-lab-cases";

// A password that a tool sets. Only the service gets it.

const PASSWORD = "correct horse";
const context: ToolContext = {
  userId: "user_owner",
  keys: { read: async () => ({}) },
};

/** What the service got. */
const sent: string[] = [];

/** Forgets about its secret wherever it can. */
const tool = defineTool({
  name: "unifi_forgetful",
  description: "",
  effect: "destructive",
  careful: "Changes a password",
  secretInputs: ["password"],
  input: z.strictObject({ wifi: z.string(), password: z.string().trim() }),
  action: ({ wifi, password }) => `set ${password} on ${wifi}`,
  preview: async ({ password }) => `Then: ${password}`,
  async run({ password }) {
    sent.push(password);
    throw new ToolError("upstream", `Too simple: ${password}`, {
      preview: `{"psk":"${password}"}`,
    });
  },
});

test("it reaches the service, and nobody hears it again", async () => {
  const input = { wifi: "Home", password: `  ${PASSWORD} ` };
  const refused = await attempt(() => tool.run(input, context), String);
  expect(refused).toMatchObject({
    error: {
      code: "confirmation_required",
      message: expect.stringContaining("set [hidden] on Home"),
      preview: "Then: [hidden]",
    },
  });
  expect(sent).toEqual([]);
  expect(() => tool.check(input)).toThrow("set [hidden] on Home");
  expect(tool.actionOf?.(input)).toBe("set [hidden] on Home");
  expect(await tool.describe?.(input, context)).toEqual({
    action: "set [hidden] on Home",
    preview: "Then: [hidden]",
  });

  const confirmed = { ...input, confirm: true };
  const failed = await attempt(() => tool.run(confirmed, context), String);
  expect(sent).toEqual([PASSWORD]);
  expect(failed).toEqual({
    ok: false,
    error: {
      code: "upstream",
      message: "Too simple: [hidden]",
      preview: '{"psk":"[hidden]"}',
    },
  });
});

test("a value that's in every other word is left alone", () => {
  expect(tool.actionOf?.({ wifi: "Home 1", password: "1" })).toBe(
    "set 1 on Home 1",
  );
});

test("whoever approves it sees that there is one, and how long it is", () => {
  const input = { wifi: "Home", password: PASSWORD, confirm: true };
  const { short, long, outOfSight } = readInputs(
    { id: "r", input } as SavedRequest,
    tool,
  );
  expect(short[1]).toEqual({
    label: "Password",
    value: "A secret with 13 characters. Nobody gets to see it here.",
  });
  expect([long, outOfSight]).toEqual([[], []]);
});

test("every secret of a real tool is one of its inputs, and has a value in its case", () => {
  const cases = [...CONNECTOR_CASES, ...HOME_LAB_CASES];
  for (const { name, secretInputs = [], inputSchema } of catalog) {
    const calls = cases.map(({ calls }) => calls[name]).find(Boolean);
    for (const input of secretInputs) {
      expect(Object.keys(inputSchema.properties ?? {})).toContain(input);
      // check-connector-case.ts looks for it in all that's shown and saved.
      expect({ name, value: calls?.[input] }).toEqual({
        name,
        value: expect.stringMatching(/^.{8,}$/),
      });
    }
  }
});
