import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defineTool,
  type Tool,
  ToolError,
  toolFile,
} from "@agent-tools/internal";
import { z } from "zod";
import {
  sayFormatArgs,
  sayFormatQuery,
  sayOutputArgs,
  sayOutputSettings,
} from "./say-format";
import { runOrThrow } from "./synthesize";

const isMac = process.platform === "darwin";
const mac = { program: "say", install: "It comes with macOS." };
const linux = {
  program: "espeak-ng",
  install: "On Debian or Ubuntu: apt install espeak-ng.",
};
const speaker = isMac ? mac : linux;

const voice = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} \x2d_+.'()]*$/u)
  .optional()
  .describe("The name of an installed voice.");
const text = z
  .string()
  .trim()
  .min(1)
  .max(20_000)
  .describe("The text to speak.");
const audioDevice = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .optional()
  .describe("An audio device name or ID. Defaults to the system output.");
const speech = z.strictObject({
  text,
  voice,
  rate: z.int().min(80).max(450).default(175).describe("Words per minute."),
});
const espeakSpeech = speech.extend({
  amplitude: z.int().min(0).max(200).default(100),
  pitch: z.int().min(0).max(99).default(50),
  pitchRange: z.int().min(0).max(99).default(50),
  wordGap: z
    .int()
    .min(0)
    .max(100)
    .default(0)
    .describe("Extra pause in units of 10 milliseconds."),
  capitals: z.int().min(0).max(99).default(0),
  lineLength: z.int().min(0).max(255).default(0),
  punctuation: z
    .boolean()
    .default(false)
    .describe("Speak punctuation marks aloud."),
  noFinalPause: z.boolean().default(false),
  deterministic: z.boolean().default(false),
});
type Speech = z.output<typeof speech>;
type EspeakSpeech = z.output<typeof espeakSpeech>;

function macArgs({ voice, rate }: Speech) {
  return [
    ...(voice ? [`--voice=${voice}`] : []),
    `--rate=${rate}`,
    "--input-file=-",
  ];
}

function linuxArgs({ voice, rate }: Speech) {
  return [...(voice ? [`-v${voice}`] : []), `-s${rate}`, "--stdin"];
}

function espeakArgs(values: EspeakSpeech) {
  const {
    amplitude,
    pitch,
    pitchRange,
    wordGap,
    capitals,
    lineLength,
    punctuation,
    noFinalPause,
    deterministic,
  } = values;
  return [
    ...linuxArgs(values),
    `-a${amplitude}`,
    `-p${pitch}`,
    `-P${pitchRange}`,
    `-g${wordGap}`,
    `-k${capitals}`,
    `-l${lineLength}`,
    ...(punctuation ? ["--punct"] : []),
    ...(noFinalPause ? ["-z"] : []),
    ...(deterministic ? ["-D"] : []),
  ];
}

function onMac() {
  if (!isMac)
    throw new ToolError("invalid_input", "This speech command requires macOS.");
}

function onLinux() {
  if (isMac)
    throw new ToolError(
      "invalid_input",
      "This speech command uses eSpeak NG on Linux.",
    );
}

/** The CLI returns one file. The engine never receives a caller's output path. */
async function render(
  engine: typeof speaker,
  name: string,
  mimeType: string,
  args: (path: string) => string[],
  stdin: string,
) {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-tts-"));
  const path = join(folder, name);
  try {
    await runOrThrow(engine.program, args(path), {
      install: engine.install,
      stdin,
      timeoutSeconds: 120,
    });
    return { file: toolFile(name, mimeType, await readFile(path)) };
  } finally {
    await rm(folder, { recursive: true });
  }
}

function spokenText(stdin: string, args: string[]) {
  return runOrThrow(speaker.program, args, {
    install: speaker.install,
    stdin,
    timeoutSeconds: 120,
  });
}

const nativeFormats = {
  aiff: "audio/aiff",
  wav: "audio/wav",
  caf: "audio/x-caf",
  m4a: "audio/mp4",
} as const;

const dictionary = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/i);

async function compile(...args: string[]) {
  onLinux();
  return {
    output: (
      await runOrThrow(linux.program, args, {
        install: linux.install,
        timeoutSeconds: 120,
      })
    ).trim(),
  };
}

export const ttsExtraTools: readonly Tool[] = [
  defineTool({
    name: "tts_list_voices",
    description:
      "List installed speech voices. On Linux you can filter by language or include voice variants.",
    effect: "read",
    input: z.strictObject({
      language: z
        .string()
        .regex(/^[\w-]+$/)
        .max(40)
        .optional(),
    }),
    async run({ language }) {
      if (isMac && language) {
        throw new ToolError(
          "invalid_input",
          "Voice filtering by language requires eSpeak NG on Linux.",
        );
      }
      const args = isMac
        ? ["-v", "?"]
        : [language ? `--voices=${language}` : "--voices"];
      return { voices: (await spokenText("", args)).trim() };
    },
  }),
  defineTool({
    name: "tts_list_audio_devices",
    description: "List the audio output devices supported by macOS speech.",
    effect: "read",
    input: z.strictObject({}),
    async run() {
      onMac();
      return { devices: (await spokenText("", ["-a", "?"])).trim() };
    },
  }),
  defineTool({
    name: "tts_list_audio_formats",
    description:
      "List the audio containers macOS speech can write, or a container's encodings or valid bit rates.",
    effect: "read",
    input: sayFormatQuery,
    async run(values) {
      onMac();
      const args = sayFormatArgs(values);
      if (values.list !== "bit-rates") {
        return { formats: (await spokenText("", args)).trim() };
      }
      // say queries bit rates for an output file, as in the system manual.
      const folder = await mkdtemp(join(tmpdir(), "agent-tools-tts-"));
      try {
        const path = join(folder, `speech.${values.format}`);
        return {
          bitRates: (
            await spokenText("", [
              ...args,
              `--output-file=${path}`,
              "--input-file=-",
            ])
          ).trim(),
        };
      } finally {
        await rm(folder, { recursive: true });
      }
    },
  }),
  defineTool({
    name: "tts_get_engine_version",
    description: "Show the eSpeak NG version installed on this machine.",
    effect: "read",
    input: z.strictObject({}),
    async run() {
      onLinux();
      return { version: (await spokenText("", ["--version"])).trim() };
    },
  }),
  defineTool({
    name: "tts_render_audio",
    description:
      "Synthesize speech to WAV on Linux, or to AIFF, WAV, CAF or M4A on macOS.",
    effect: "read",
    returnsFile: true,
    privateInputs: ["text"],
    input: speech.extend(sayOutputSettings),
    run(values) {
      const { text, format, sampleRate, channels, encoding, bitRate, quality } =
        values;
      if (
        !isMac &&
        (format !== "wav" ||
          sampleRate ||
          channels ||
          encoding ||
          bitRate ||
          quality !== undefined)
      ) {
        throw new ToolError(
          "invalid_input",
          "On Linux this tool supports WAV with the engine's default audio settings.",
        );
      }
      const args = (path: string) =>
        isMac
          ? [
              ...macArgs(values),
              `--output-file=${path}`,
              ...sayOutputArgs(values),
            ]
          : [...linuxArgs(values), `-w${path}`];
      return render(
        speaker,
        `speech.${format}`,
        nativeFormats[format],
        args,
        text,
      );
    },
  }),
  defineTool({
    name: "tts_render_with_espeak",
    description:
      "Make a WAV with eSpeak NG pitch, volume, timing and punctuation controls. Can interpret local SSML markup.",
    effect: "read",
    returnsFile: true,
    privateInputs: ["text"],
    input: espeakSpeech.extend({
      markup: z
        .boolean()
        .default(false)
        .describe(
          "Interpret SSML. External audio and document references are refused.",
        ),
      breakScale: z
        .int()
        .min(0)
        .max(500)
        .default(100)
        .describe("SSML break duration as a percentage."),
    }),
    run(values) {
      onLinux();
      const { markup, text, breakScale } = values;
      if (
        markup &&
        /<\s*[!?]|<\s*(?:[\w-]+:)?(?:audio|lexicon|lookup)\b|\b(?:src|href|uri)\s*=/i.test(
          text,
        )
      ) {
        throw new ToolError(
          "invalid_input",
          "Use inline speech markup without external resources.",
        );
      }
      return render(
        linux,
        "speech.wav",
        "audio/wav",
        (path) => [
          ...espeakArgs(values),
          `-w${path}`,
          ...(markup ? ["-m", `--ssml-break=${breakScale}`] : []),
        ],
        text,
      );
    },
  }),
  defineTool({
    name: "tts_transcribe_phonemes",
    description:
      "Show how eSpeak NG pronounces text using IPA, phoneme mnemonics or a translation trace.",
    effect: "read",
    privateInputs: ["text"],
    input: speech.extend({
      format: z.enum(["ipa", "mnemonics", "trace"]).default("ipa"),
      separator: z.string().regex(/^\S$/u).optional(),
    }),
    async run(values) {
      onLinux();
      const mode = { ipa: "--ipa", mnemonics: "-x", trace: "-X" }[
        values.format
      ];
      const separator = values.separator ? [`--sep=${values.separator}`] : [];
      return {
        phonemes: (
          await spokenText(values.text, [
            ...linuxArgs(values),
            "-q",
            mode,
            ...separator,
          ])
        ).trim(),
      };
    },
  }),
  defineTool({
    name: "tts_get_mbrola_phonemes",
    description:
      "Get MBROLA phoneme data for text using an installed eSpeak NG MBROLA voice on Linux.",
    effect: "read",
    privateInputs: ["text"],
    input: speech.extend({
      voice: z
        .string()
        .regex(/^mb-[a-z0-9][a-z0-9-]*$/i)
        .max(38)
        .describe("An installed MBROLA voice, such as mb-us1."),
    }),
    async run(values) {
      onLinux();
      const phonemes = (
        await spokenText(values.text, [...linuxArgs(values), "-q", "--pho"])
      ).trim();
      if (!phonemes) {
        throw new ToolError(
          "upstream",
          "eSpeak NG returned no MBROLA phoneme data. Check that this voice and the MBROLA backend are installed.",
        );
      }
      return { phonemes };
    },
  }),
  defineTool({
    name: "tts_play_speech",
    description:
      "Play speech through an audio output on the machine running the CLI.",
    effect: "destructive",
    careful: "Plays sound aloud",
    privateInputs: ["text"],
    input: speech.extend({ device: audioDevice }),
    action: ({ device }) =>
      `play speech on ${device ?? "the default audio output"}`,
    async run(values) {
      const { text, device } = values;
      const args = isMac ? macArgs(values) : linuxArgs(values);
      if (device) args.push(isMac ? `--audio-device=${device}` : `-d${device}`);
      await spokenText(text, args);
      return { played: true };
    },
  }),
  defineTool({
    name: "tts_stream_speech",
    description: "Send synthesized speech through macOS AUNetSend.",
    effect: "destructive",
    careful: "Sends audio over network",
    privateInputs: ["text"],
    input: speech.extend({
      service: z
        .string()
        .regex(/^[\w.-]{1,63}$/)
        .default("AUNetSend"),
      port: z.int().min(1024).max(65535),
    }),
    action: ({ service, port }) =>
      `stream speech through ${service} on port ${port}`,
    async run(values) {
      onMac();
      await spokenText(values.text, [
        ...macArgs(values),
        `--network-send=${values.service}:${values.port}`,
      ]);
      return { streamed: true };
    },
  }),
  defineTool({
    name: "tts_compile_dictionary",
    description:
      "Build eSpeak NG's pronunciation dictionary from source files in the current working directory.",
    effect: "destructive",
    careful: "Replaces speech engine data",
    input: z.strictObject({
      language: dictionary,
      debugInfo: z.boolean().default(false),
    }),
    action: ({ language }) =>
      `compile the eSpeak NG dictionary for ${language}`,
    run: ({ language, debugInfo }) =>
      compile(`--compile${debugInfo ? "-debug" : ""}=${language}`),
  }),
  defineTool({
    name: "tts_compile_mbrola",
    description:
      "Compile MBROLA voice data with an eSpeak NG build that supports MBROLA.",
    effect: "destructive",
    careful: "Replaces speech engine data",
    input: z.strictObject({ voice: dictionary }),
    action: ({ voice }) => `compile the eSpeak NG MBROLA voice ${voice}`,
    run: ({ voice }) => compile(`--compile-mbrola=${voice}`),
  }),
  defineTool({
    name: "tts_compile_intonations",
    description:
      "Rebuild the eSpeak NG intonation data from local source files.",
    effect: "destructive",
    careful: "Replaces speech engine data",
    input: z.strictObject({}),
    action: () => "compile the eSpeak NG intonation data",
    run: () => compile("--compile-intonations"),
  }),
  defineTool({
    name: "tts_compile_phonemes",
    description:
      "Rebuild the eSpeak NG phoneme data from its default source directory.",
    effect: "destructive",
    careful: "Replaces speech engine data",
    input: z.strictObject({}),
    action: () => "compile the eSpeak NG phoneme data",
    run: () => compile("--compile-phonemes"),
  }),
];
