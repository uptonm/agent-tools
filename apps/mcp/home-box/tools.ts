import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { listEntries } from "../connectors/entries";
import { HEALTH_GAP_MS } from "../db/home-box-health";
import { attempt } from "../server/attempt";
import { availability } from "./availability";
import { checkOnHomeBox } from "./call";
import { readDevices } from "./devices";
import { EXPLANATIONS } from "./problems";
import { isOutdated } from "./request";
import { findGuard } from "./send";
import { loadHomeBox } from "./state";
import { homeBoxSetupStatus } from "./status";

export async function readHomeConnection(userId: string) {
  const home = await loadHomeBox(userId, false);
  if (!home) {
    const setup = await homeBoxSetupStatus(userId);
    return {
      href: "/home-connection",
      state: setup.state === "unlocked" ? "checking-lock" : "not-set-up",
      machine: setup.state === "unlocked" ? setup.machine : null,
      tunnel: null,
      devices: { total: 0, answering: 0, entries: [] },
      availability: { state: "no-observations" },
    };
  }

  const { box, sent, health, isOnline, isStarting, isUnfinished } = home;
  const [guard, devices] = await Promise.all([
    box.machine.revokedAt ? "not-checked" : findGuard(box.address),
    listEntries(userId).then((entries) =>
      readDevices(userId, entries, isOnline, (connector, owner) =>
        attempt(() => checkOnHomeBox(owner, connector, undefined, false)),
      ),
    ),
  ]);
  const observations = health?.observations ?? [];
  // Repeated approval previews in the same minute show the same history.
  const now = Math.max(
    Math.floor(Date.now() / 60_000) * 60_000,
    observations.at(-1)?.at ?? 0,
  );
  const { start, totals, uptime, events } = availability(observations, now);
  const lastCheckAt = observations.at(-1)?.at ?? null;
  return {
    href: "/home-connection",
    state: isOnline
      ? "online"
      : isStarting
        ? "starting"
        : isUnfinished
          ? "unfinished"
          : "offline",
    machine: {
      id: box.machine.id,
      name: box.machine.name,
      lastSeenAt: box.lastSeenAt?.toISOString() ?? null,
    },
    tunnel: {
      managed: box.isOurTunnel,
      guard,
      lastRecordedHandshakeAt: health?.lastHandshakeAt ?? null,
      outdated: "reply" in sent ? isOutdated(sent.reply.code) : null,
      problem:
        "problem" in sent
          ? { code: sent.problem, message: EXPLANATIONS[sent.problem].message }
          : null,
    },
    devices: {
      total: devices.length,
      answering: devices.filter(({ answering }) => answering).length,
      entries: devices.map(({ connector, answering, unreachable }) => ({
        service: connector.service,
        name: connector.label,
        state: unreachable
          ? "unreachable"
          : answering
            ? "answering"
            : "not-answering",
      })),
    },
    availability: {
      state:
        uptime === null
          ? "no-observations"
          : lastCheckAt !== null && now - lastCheckAt >= HEALTH_GAP_MS
            ? "stale"
            : "current",
      from: start,
      to: now,
      lastCheckAt,
      durationMs: totals,
      uptimePercent: uptime,
      recentEvents: events.slice(0, 10),
    },
  };
}

const status = defineTool({
  name: "home_connection_status",
  description:
    "Read the Home Connection tunnel, local connector health, and recorded 24-hour availability. History can be stale or contain periods with no data.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({}),
  run: (_, { userId }) => readHomeConnection(userId),
});

export const homeConnectionTools = [status];
