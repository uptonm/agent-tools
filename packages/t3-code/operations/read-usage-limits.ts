import { createConnection } from "node:net";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

const SOCKET = "/run/agent-tools-t3-usage.sock";
const TIMEOUT_MS = 25_000;
const MAX_BYTES = 1_000_000;
const timestamp = z.iso.datetime({ offset: true });
const label = z.string().trim().min(1);

// The command also reports linked quota sources and account metadata. Read only
// windows from instances on this T3 server, and never pass through raw fields.
const report = z.object({
  cached: z.literal(true),
  accounts: z.array(
    z.object({
      sourceLabel: z.string().nullable(),
      driver: z.string().regex(/^[a-z][a-zA-Z0-9._-]*$/),
      displayName: label.nullable().optional(),
      id: z.string().optional(),
      email: z.string().nullish(),
      plan: z.string().nullish(),
      workspaceId: z.string().nullish(),
      limits: z.object({
        checkedAt: timestamp,
        resetCredits: z
          .object({ availableCount: z.int().nonnegative() })
          .optional(),
        windows: z.array(
          z.object({
            kind: z.enum(["session", "weekly", "monthly", "other"]),
            label,
            usedPercent: z.number().min(0).max(100),
            resetsAt: timestamp.optional(),
            windowDurationMins: z.int().nonnegative().optional(),
          }),
        ),
      }),
    }),
  ),
});

function publicLabel(name: string | null | undefined, privateLabels: string[]) {
  if (
    !name ||
    name.includes("@") ||
    /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i.test(name)
  ) {
    return undefined;
  }
  return privateLabels.some((value) => name.toLowerCase().includes(value))
    ? undefined
    : name;
}

function project(raw: string) {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw badReport();
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) throw badReport();
  return {
    providers: parsed.data.accounts
      .filter(({ sourceLabel }) => sourceLabel === null)
      .map((account) => {
        const { driver, limits } = account;
        const privateLabels = [
          account.email,
          account.id,
          account.plan,
          account.workspaceId,
        ].flatMap((value) =>
          value?.trim() ? [value.trim().toLowerCase()] : [],
        );
        const instanceLabel = publicLabel(account.displayName, privateLabels);
        return {
          provider: driver,
          ...(instanceLabel && { instanceLabel }),
          checkedAt: limits.checkedAt,
          ...(limits.resetCredits && {
            resetCredits: limits.resetCredits.availableCount,
          }),
          windows: limits.windows.map(
            ({ kind, label, usedPercent, resetsAt, windowDurationMins }) => {
              const windowLabel = publicLabel(label, privateLabels);
              return {
                kind,
                ...(windowLabel && { label: windowLabel }),
                remainingPercent: Number((100 - usedPercent).toFixed(2)),
                ...(resetsAt && { resetsAt }),
                ...(windowDurationMins !== undefined && { windowDurationMins }),
              };
            },
          ),
        };
      }),
  };
}

const badReport = () =>
  new ToolError(
    "upstream",
    "The T3 Code usage command did not return a cached limits report. Check that T3 Code is running and the local usage service uses the same version.",
  );

/** Opening this local socket starts the fixed `t3 usage limits` command as T3's Unix user. */
export async function readUsageLimits() {
  const socket = createConnection({
    path: SOCKET,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of socket as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > MAX_BYTES) throw badReport();
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError(
      "upstream",
      "Home Connection could not read the T3 Code usage socket. Check the local usage service on the T3 Code machine.",
    );
  } finally {
    socket.destroy();
  }
  return project(Buffer.concat(chunks, size).toString("utf8"));
}
