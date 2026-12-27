import { expect, test } from "bun:test";
import { availability } from "../../apps/mcp/home-box/availability";

const minute = 60_000;
const now = Date.parse("2027-01-14T15:20:00Z");
const before = (minutes: number) => now - minutes * minute;

test("the same observed outage contributes to the bar, uptime and connection events", () => {
  const history = availability(
    [
      { at: before(30), online: true, since: before(30) },
      { at: before(24), online: false, since: before(24) },
      { at: before(16), online: true, since: before(16) },
      { at: before(6), online: false, since: before(6) },
    ],
    now,
  );
  expect(history.totals).toEqual({
    online: 16 * minute,
    offline: 14 * minute,
    unknown: 1410 * minute,
  });
  expect(history.uptime).toBeCloseTo((100 * 16) / 30);
  expect(history.periods.at(-1)).toEqual({
    from: before(6),
    to: now,
    state: "offline",
  });
  expect(history.events).toEqual([
    { at: before(6), online: false, offlineFor: null },
    { at: before(16), online: true, offlineFor: 8 * minute },
    { at: before(24), online: false, offlineFor: null },
  ]);
});

test("the chart clips at 24 hours and leaves gaps after missed checks", () => {
  const history = availability(
    [
      { at: before(1450), online: false, since: before(1500) },
      { at: before(10), online: true, since: before(10) },
    ],
    now,
  );
  expect(history.periods).toEqual([
    { from: before(1440), to: before(1420), state: "offline" },
    { from: before(1420), to: before(10), state: "unknown" },
    { from: before(10), to: now, state: "online" },
  ]);
  expect(history.events).toEqual([
    { at: before(10), online: true, offlineFor: null },
  ]);
  expect(availability([], now).uptime).toBeNull();
});
