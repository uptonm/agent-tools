import { expect, test } from "bun:test";
import { judgePresent } from "../../apps/cli/home-connection/look/conflicts";
import {
  checkMayReplace,
  type Present,
} from "../../apps/cli/home-connection/look/present";
import {
  CLI_FILE,
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  leadingOn,
  pageOf,
  UNIT_FILE,
  USER_FOLDER,
} from "../../apps/cli/home-connection/names";
import { describePlan, planOf } from "../../apps/cli/home-connection/plan";
import { planRemoval } from "../../apps/cli/home-connection/removal";
import { textOf } from "../../apps/cli/home-connection/report";

/** Only what these decide by. The virtual machines in vm/ show that the look itself is right. */
const NOTHING: Present = {
  record: undefined,
  account: undefined,
  cli: "missing",
  cliWriters: undefined,
  release: undefined,
  copy: undefined,
  user: "missing",
  hasFolder: false,
  unit: "missing",
  isUnitCurrent: false,
  service: { isActive: false, isEnabled: false, pid: 0 },
  cloudflared: undefined,
  keyring: "missing",
  source: "missing",
  otherSource: undefined,
  hasOwnTunnel: false,
};
const account = { uid: 990, gid: 990, folder: USER_FOLDER };
const INSTALLED: Present = {
  ...NOTHING,
  record: {
    files: { [UNIT_FILE]: ["x"], [CLI_FILE]: ["x"] },
    user: { uid: 990 },
    cloudflared: true,
  },
  account,
  cli: "ours",
  release: 28,
  user: "ours",
  hasFolder: true,
  unit: "ours",
  isUnitCurrent: true,
  service: { isActive: true, isEnabled: true, pid: 1 },
  cloudflared: "/usr/bin/cloudflared",
  keyring: "ours",
  source: "ours",
};
const BY_HAND: Present = {
  ...INSTALLED,
  record: undefined,
  cli: "theirs",
  user: "theirs",
  unit: "theirs",
  keyring: "theirs",
  source: "theirs",
};

const problemsOf = (present: Present, mayUseExisting = false) =>
  [...judgePresent(present, mayUseExisting)]
    .filter(({ state }) => state === "problem")
    .map(({ text }) => text);

test("a new machine gets everything, and one that's online nothing", () => {
  expect(planOf(NOTHING, false)).toEqual([
    "cli",
    "user",
    "cloudflared",
    "unit",
    "sign-in",
    "start",
  ]);
  expect(planOf(INSTALLED, true)).toEqual([]);
});

test("a repair makes what's missing, and checks the sign-in", () => {
  const plan = (missing: Partial<Present>) =>
    planOf({ ...INSTALLED, ...missing }, false);
  expect(plan({})).toEqual(["sign-in", "start"]);
  expect(plan({ cli: "missing" })).toEqual(["cli", "sign-in", "start"]);
  expect(plan({ cloudflared: undefined })).toContain("cloudflared");
  expect(plan({ hasFolder: false })).toContain("user");
  // An older install made it. One that somebody changed stays.
  expect(plan({ isUnitCurrent: false })).toContain("unit");
  const isUnitCurrent = false;
  expect(plan({ unit: "changed", isUnitCurrent })).not.toContain("unit");
  expect(plan({ unit: "theirs", isUnitCurrent })).not.toContain("unit");
});

test("the plan names every file it writes", () => {
  const text = textOf(describePlan(planOf(NOTHING, false), 28));
  for (const path of [
    CLI_FILE,
    USER_FOLDER,
    UNIT_FILE,
    CLOUDFLARE_SOURCE,
    CLOUDFLARE_KEYRING,
    "/etc/agent-tools/home-connection.json",
  ]) {
    expect(text).toContain(path);
  }
});

test("what install didn't make is only used when the user says so", () => {
  expect(problemsOf(NOTHING)).toEqual([]);
  expect(problemsOf(INSTALLED)).toEqual([]);
  expect(problemsOf(BY_HAND)).toHaveLength(1);
  expect(problemsOf(BY_HAND, true)).toEqual([]);
});

test("some things are in the way whatever the user says", () => {
  const stops = (present: Partial<Present>, base = NOTHING) =>
    problemsOf({ ...base, ...present }, true).length;
  expect(stops({ hasFolder: true })).toBe(1);
  expect(stops({ account: { ...account, folder: "/srv" } }, BY_HAND)).toBe(1);
  expect(stops({ account: { ...account, uid: 0 } }, BY_HAND)).toBe(1);
  expect(stops({ cliWriters: "/usr/local/bin" }, BY_HAND)).toBe(1);
  expect(stops({ keyring: "theirs" })).toBe(1);
  expect(stops({ source: "changed" })).toBe(1);
  expect(stops({ otherSource: "/etc/apt/sources.list" })).toBe(1);
  // With cloudflared there, nobody needs its source.
  expect(stops({ keyring: "theirs", cloudflared: "/usr/bin/x" })).toBe(0);
});

test("the sign-in's link leads on, and the second one names the machine", () => {
  expect(leadingOn("https://app.test/device?user_code=ABCD-EFGH")).toBe(
    "https://app.test/device?user_code=ABCD-EFGH&for=home-connection",
  );
  expect(pageOf("https://app.test")).toBe("https://app.test/home-connection");
  const link = pageOf("https://app.test", "an-id");
  expect(link).toBe("https://app.test/home-connection?machine=an-id");
  const say = (isLedOn: boolean) =>
    textOf({ event: "choose", link, machine: "nas", isLedOn });
  expect(say(true)).toContain('"Go on to Home Connection", press that.');
  expect(say(false)).not.toContain("Go on to");
});

test("uninstall takes away only what's on the list and unchanged", () => {
  expect(planRemoval(BY_HAND)).toEqual({ steps: [], files: [], keeps: [] });
  expect(planRemoval(INSTALLED)).toEqual({
    steps: ["service", "user", "cloudflared", "files"],
    files: [UNIT_FILE, CLI_FILE, CLOUDFLARE_SOURCE, CLOUDFLARE_KEYRING],
    keeps: [],
  });
  const changed = planRemoval({ ...INSTALLED, unit: "changed", cli: "theirs" });
  expect(changed.files).toEqual([CLOUDFLARE_SOURCE, CLOUDFLARE_KEYRING]);
  expect(changed.keeps).toHaveLength(2);
  // A run was killed while it copied the CLI.
  const copy = "/usr/local/bin/.agent-tools-x";
  expect(planRemoval({ ...INSTALLED, copy }).files).toContain(copy);
  // apt needs the key for as long as it has the source.
  const source = planRemoval({ ...INSTALLED, source: "changed" });
  expect(source.files).toEqual([UNIT_FILE, CLI_FILE]);
  expect(source.keeps).toHaveLength(2);
  // A tunnel that was made by hand goes on working, and getting its updates.
  const shared = planRemoval({ ...INSTALLED, hasOwnTunnel: true });
  expect(shared.steps).toEqual(["service", "user", "files"]);
  expect(shared.files).toEqual([UNIT_FILE, CLI_FILE]);
  expect(planRemoval({ ...INSTALLED, user: "theirs" }).steps).not.toContain(
    "user",
  );
});

test("upgrade only replaces what install made, or what says its release", () => {
  const refuses = (...cli: Parameters<typeof checkMayReplace>) => {
    try {
      checkMayReplace(...cli);
      return false;
    } catch {
      return true;
    }
  };
  expect(refuses("ours", 28)).toBe(false);
  // One that doesn't start any more is repaired like that.
  expect(refuses("ours", undefined)).toBe(false);
  expect(refuses("theirs", 28)).toBe(false);
  expect(refuses("theirs", undefined)).toBe(true);
  expect(refuses("changed", undefined)).toBe(true);
});
