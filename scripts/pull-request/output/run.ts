import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { CONNECTOR_CASES } from "../../../tests/connector-cases";
import { HOME_LAB_CASES } from "../../../tests/home-lab-cases";
import type { Sample } from "../sample/start";

/** Runs the CLI of one version, and keeps what it prints. */

/** By command, as somebody types it. */
export type Printed = Record<string, string>;

/** The commands that aren't about one tool. */
const COMMANDS = [[], ["skill"], ["home-connection", "--help"]];
/** The CLI's own services, which every machine has. */
const ON_THIS_MACHINE = ["graphite", "tts"];
const AT_ONCE = 6;

type Machine = Awaited<ReturnType<Sample["signInMachine"]>>;
type Input = Record<string, string | number | boolean>;

/** The calls that the tests make: one good one for each tool that has one. */
const CALLS: Record<string, Input> = Object.assign(
  {},
  ...[...CONNECTOR_CASES, ...HOME_LAB_CASES].map(({ calls }) => calls),
);

/** What's another one each time, in any version. */
const withoutChance = (text: string, home: string) =>
  text
    .replaceAll(home, "~")
    .replaceAll(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      "<id>",
    )
    .replaceAll(
      /(\d{4}-\d\d-\d\dT\d\d):\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)/g,
      "$1:…",
    )
    .replaceAll(/(localhost|127\.0\.0\.1):\d+/g, "$1:<port>");

async function inParallel<T>(
  items: readonly T[],
  work: (item: T) => Promise<void>,
) {
  const left = [...items];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let item = left.shift(); item !== undefined; item = left.shift()) {
        await work(item);
      }
    }),
  );
}

const flagOf = (name: string) =>
  `--${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** The flags for a tool's input. A file is Base64 there, and a path here. */
async function flagsFor(machine: Machine, input: Input, files: Set<string>) {
  const flags: string[] = [];
  for (const [name, value] of Object.entries(input)) {
    if (files.has(name)) {
      const path = join(machine.home, `${name}.bin`);
      await writeFile(path, Buffer.from(String(value), "base64"));
      flags.push(`${flagOf(name)}=${path}`);
    } else {
      flags.push(value === true ? flagOf(name) : `${flagOf(name)}=${value}`);
    }
  }
  return flags;
}

export async function runCommands(sample: Sample): Promise<Printed> {
  const machine = await sample.signInMachine();
  const printed: Printed = {};
  async function print(argv: string[], as = argv) {
    const { stdout, stderr } = await machine.run(...argv);
    const text = withoutChance(stdout + stderr, machine.home).trim();
    printed[["agent-tools", ...as].join(" ")] = text;
  }

  // Which tools there are is up to this version, and not to the one that this runs in.
  const response = await fetch(`${sample.app}/api/tools`, {
    headers: { authorization: `Bearer ${await machine.token()}` },
  });
  const tools: {
    name: string;
    effect: string;
    returnsFile?: boolean;
    inputSchema: { properties?: Record<string, { contentEncoding?: string }> };
  }[] = await response.json();

  const services = connectors.map(({ service }) => service);
  await inParallel(
    [...COMMANDS, ...[...ON_THIS_MACHINE, ...services].map((each) => [each])],
    (argv) => print(argv),
  );
  const commandOf = (name: string) => {
    const [service = "", ...action] = name.split("_");
    return [service, action.join("-")];
  };
  await inParallel(tools, ({ name }) => print([...commandOf(name), "--help"]));

  const called = tools.filter(({ name }) => CALLS[name]);
  const call = async ({
    name,
    effect,
    returnsFile,
    inputSchema,
  }: (typeof tools)[number]) => {
    const files = Object.entries(inputSchema.properties ?? {})
      .filter(([, { contentEncoding }]) => contentEncoding)
      .map(([field]) => field);
    const flags = await flagsFor(machine, CALLS[name] ?? {}, new Set(files));
    const argv = [...commandOf(name), ...flags];
    // Without its yes, a change only says what it would do.
    if (effect !== "read") await print(argv);
    const yes = effect === "read" ? [] : ["--confirm"];
    const to = returnsFile ? ["--out", join(machine.home, name)] : [];
    await print([...argv, ...yes, ...to], [...argv, ...yes]);
  };
  await inParallel(
    called.filter(({ effect }) => effect === "read"),
    call,
  );
  // One after the other, because a change can depend on the one before.
  for (const tool of called.filter(({ effect }) => effect !== "read")) {
    await call(tool);
  }
  return printed;
}
