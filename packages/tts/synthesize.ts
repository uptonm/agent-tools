import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ToolError, toolFile } from "@agent-tools/internal";
import { runProgram } from "@agent-tools/internal/program";

interface Speaker {
  readonly program: string;
  readonly install: string;
  readonly voice: string;
  args(voice: string, rate: number, path: string): string[];
}

// Both read the text from stdin, so it can't be taken for a flag.
const SAY: Speaker = {
  program: "say",
  install: "It comes with macOS.",
  voice: "Samantha",
  args: (voice, rate, path) => [
    ...["-v", voice, "-r", String(rate)],
    ...["-o", path, "-f", "-"],
  ],
};
const ESPEAK: Speaker = {
  program: "espeak-ng",
  install: "On Debian or Ubuntu: apt install espeak-ng.",
  voice: "en",
  args: (voice, rate, path) => [
    ...["-v", voice, "-s", String(rate)],
    ...["-w", path, "--stdin"],
  ],
};

export async function runOrThrow(
  ...[program, args, options]: Parameters<typeof runProgram>
) {
  // eSpeak NG's bulk reader replaces the final input byte with NUL.
  const stdin =
    program === "espeak-ng" && args.includes("--stdin") && options.stdin
      ? `${options.stdin}\n`
      : options.stdin;
  const { exitCode, stdout, stderr } = await runProgram(program, args, {
    ...options,
    ...(stdin !== undefined && { stdin }),
  });
  if (exitCode === 0) return stdout;
  throw new ToolError("upstream", `${program}: ${stderr.trim() || exitCode}`);
}

/** MP3, because it's what every Sonos speaker plays. */
export async function synthesize(text: string, rate: number, asked?: string) {
  const speaker = process.platform === "darwin" ? SAY : ESPEAK;
  const { program, install } = speaker;
  const voice = asked ?? speaker.voice;
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-tts-"));
  const spoken = join(folder, program === "say" ? "speech.aiff" : "speech.wav");
  const mp3 = join(folder, "speech.mp3");
  try {
    await runOrThrow(program, speaker.args(voice, rate, spoken), {
      install,
      stdin: text,
      timeoutSeconds: 120,
    });
    await runOrThrow("lame", ["--quiet", "-V", "2", spoken, mp3], {
      install:
        "On macOS: brew install lame. On Debian or Ubuntu: apt install lame.",
      timeoutSeconds: 120,
    });
    const file = toolFile("speech.mp3", "audio/mpeg", await readFile(mp3));
    return { program, voice, rate, file };
  } finally {
    await rm(folder, { recursive: true });
  }
}
