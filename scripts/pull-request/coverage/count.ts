import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createInstrumenter, type FileMap } from "istanbul-lib-instrument";

/**
 * Changes a copy of the code so that it writes down what of it runs. So every
 * process counts that a test starts: the compiled CLI, `serve` and the site's
 * server, and not only the test's own.
 */

const CODE = new Bun.Glob("{apps,packages,scripts}/**/*.{ts,tsx}");
/** Not written here, or made from something else, such as the settings for a build without types. */
const LEFT_OUT =
  /node_modules|\.next\/|\.d\.ts$|^packages\/design-kit\/(export|built)\/|^apps\/mcp\/(app|next)\.config\.ts$/;

/** Next reads these without running the file, so they have to stay as they are. */
const FOR_NEXT =
  /^(?=export const (?:dynamic|dynamicParams|revalidate|fetchCache|runtime|preferredRegion|maxDuration|config)\b)/gm;

/** By file: the numbers of the statements that ran, and of the branches. */
export type Ran = Record<string, [statements: string[], branches: string[]]>;

/**
 * Goes into every file, and runs once in each process. It writes four times a
 * second, because some tests end a process without a chance to do anything.
 */
function record(folder: string) {
  const all = globalThis as {
    isRecording?: boolean;
    /** For save-each.ts. */
    saveWhatRan?: () => void;
    __coverage__?: Record<
      string,
      { s: Record<string, number>; b: Record<string, number[]> }
    >;
  };
  const { process } = globalThis;
  // In a browser there's nowhere to write to. A build renders pages too, and that's no test.
  if (
    all.isRecording ||
    !process?.getBuiltinModule ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  all.isRecording = true;
  const { renameSync, writeFileSync } = process.getBuiltinModule("node:fs");
  const file = `${folder}/${crypto.randomUUID()}.json`;
  let last = "";
  const save = () => {
    const ran: Ran = {};
    for (const [path, { s, b }] of Object.entries(all.__coverage__ ?? {})) {
      ran[path] = [
        Object.keys(s).filter((id) => s[id]),
        Object.keys(b).flatMap((id) =>
          (b[id] ?? []).flatMap((times, arm) =>
            times ? [`${id}.${arm}`] : [],
          ),
        ),
      ];
    }
    const text = JSON.stringify(ran);
    if (text === last) return;
    last = text;
    try {
      // In two steps, because the process can end in the middle of one.
      writeFileSync(`${file}.new`, text);
      renameSync(`${file}.new`, file);
    } catch {
      // A test can keep a process from writing files. That's no reason to end it.
    }
  };
  all.saveWhatRan = save;
  process.on("exit", save);
  setInterval(save, 250).unref();
}

/** A file as it was, and what there is to run in it. */
export interface Counted {
  text: string;
  map: FileMap;
}

/** Has all code of this version write what runs into `out`. */
export async function countIn(
  folder: string,
  out: string,
): Promise<Record<string, Counted>> {
  await mkdir(out, { recursive: true });
  const files: Record<string, Counted> = {};
  for await (const path of CODE.scan(folder)) {
    if (LEFT_OUT.test(path)) continue;
    const file = join(folder, path);
    const text = await Bun.file(file).text();
    const instrumenter = createInstrumenter({
      esModules: true,
      preserveComments: true,
      coverageGlobalScope: "globalThis",
      coverageGlobalScopeFunc: false,
      parserPlugins: ["typescript", ...(path.endsWith("x") ? ["jsx"] : [])],
    });
    const counted = instrumenter.instrumentSync(
      text.replaceAll(FOR_NEXT, "/* istanbul ignore next */ "),
      path,
    );
    files[path] = { text, map: instrumenter.lastFileCoverage() };
    await Bun.write(
      file,
      `${counted}\n;(${record})(${JSON.stringify(out)});\n`,
    );
  }
  return files;
}
