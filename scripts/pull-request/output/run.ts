import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { CONNECTOR_CASES } from "../../../tests/connector-cases";
import { HOME_LAB_CASES } from "../../../tests/home-lab-cases";
import { withoutChance } from "../chance";
import { inParallel } from "../in-parallel";
import { FAILED_CALL } from "../sample/data";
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

interface Tool {
  name: string;
  effect: string;
  returnsFile?: boolean;
  inputSchema: { properties?: Record<string, { contentEncoding?: string }> };
}

/** The calls that the tests make: one good one for each tool that has one. */
const CALLS: Record<string, Input> = Object.assign(
  {
    activity_list: { limit: 2 },
    activity_get: { id: FAILED_CALL },
    usage_get: { days: 7 },
  },
  ...[...CONNECTOR_CASES, ...HOME_LAB_CASES].map(({ calls }) => calls),
);

const flagOf = (name: string) =>
  `--${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** As somebody types it: `--text="Hello there"`. */
const asTyped = (argument: string) =>
  /\s/.test(argument)
    ? argument.replace(/^(--[a-z-]+=)?(.*)$/s, '$1"$2"')
    : argument;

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
    const text = withoutChance(stdout + stderr)
      .replaceAll(machine.home, "~")
      .trim();
    const command = ["agent-tools", ...as.map(asTyped)].join(" ");
    printed[withoutChance(command)] = text;
  }

  // Which tools there are is up to this version, and not to the one that this runs in.
  const response = await fetch(`${sample.app}/api/tools`, {
    headers: { authorization: `Bearer ${await machine.token()}` },
  });
  const { tools }: { tools: Tool[] } = await response.json();

  const services = connectors.map(({ service }) => service);
  await inParallel(
    [...COMMANDS, ...[...ON_THIS_MACHINE, ...services].map((each) => [each])],
    AT_ONCE,
    (argv) => print(argv),
  );
  const commandOf = (name: string) => {
    const [service = "", ...action] = name.split("_");
    return [service, action.join("-")];
  };
  await inParallel(tools, AT_ONCE, ({ name }) =>
    print([...commandOf(name), "--help"]),
  );

  const called = tools.filter(({ name }) => CALLS[name]);
  const call = async ({ name, effect, returnsFile, inputSchema }: Tool) => {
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
    AT_ONCE,
    call,
  );
  // One after the other, because a change can depend on the one before.
  for (const tool of called.filter(({ effect }) => effect !== "read")) {
    await call(tool);
  }
  return printed;
}
