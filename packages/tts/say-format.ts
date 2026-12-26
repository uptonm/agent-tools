import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

export const nativeFormat = z.enum(["aiff", "wav", "caf", "m4a"]);

export const sayFormatQuery = z.strictObject({
  format: nativeFormat.optional().describe("The audio container to inspect."),
  list: z.enum(["formats", "encodings", "bit-rates"]).optional(),
});

export const sayOutputSettings = {
  format: nativeFormat.default("wav"),
  sampleRate: z
    .int()
    .min(8000)
    .max(192000)
    .optional()
    .describe("Sample rate in Hz on macOS."),
  channels: z
    .int()
    .min(1)
    .max(2)
    .optional()
    .describe("Channel count on macOS."),
  encoding: z
    .string()
    .regex(/^[a-z0-9]{1,8}$/i)
    .optional()
    .describe("macOS audio data format, such as aac, alac or LEI16."),
  bitRate: z
    .int()
    .positive()
    .optional()
    .describe("macOS audio bit rate in bits per second."),
  quality: z
    .int()
    .min(0)
    .max(127)
    .optional()
    .describe("macOS audio converter quality from 0 to 127."),
};

const containers = {
  aiff: { identifier: "AIFF", encoding: "BEI16" },
  wav: { identifier: "WAVE", encoding: "LEI16" },
  caf: { identifier: "caff", encoding: "LEI16" },
  m4a: { identifier: "m4af", encoding: "aac" },
};

export function sayFormatArgs({
  format,
  list = format ? "encodings" : "formats",
}: z.output<typeof sayFormatQuery>) {
  if (list === "formats") return ["--file-format=?"];
  if (!format) {
    throw new ToolError(
      "invalid_input",
      "Choose an audio container to list its encodings or bit rates.",
    );
  }
  return [
    `--file-format=${containers[format].identifier}`,
    list === "encodings" ? "--data-format=?" : "--bit-rate=?",
  ];
}

type OutputSettings = z.output<z.ZodObject<typeof sayOutputSettings>>;

export function sayOutputArgs({
  format,
  encoding,
  sampleRate,
  channels,
  bitRate,
  quality,
}: OutputSettings) {
  const { identifier, encoding: defaultEncoding } = containers[format];
  return [
    `--file-format=${identifier}`,
    ...(encoding || sampleRate
      ? [
          `--data-format=${encoding ?? defaultEncoding}${sampleRate ? `@${sampleRate}` : ""}`,
        ]
      : []),
    ...(channels === undefined ? [] : [`--channels=${channels}`]),
    ...(bitRate === undefined ? [] : [`--bit-rate=${bitRate}`]),
    ...(quality === undefined ? [] : [`--quality=${quality}`]),
  ];
}
