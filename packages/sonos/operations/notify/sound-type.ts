import { ToolError } from "@agent-tools/internal";

export interface SoundType {
  mimeType: string;
  extension: string;
}

const type = (mimeType: string, extension: string): SoundType => ({
  mimeType,
  extension,
});

/** Tells from the first bytes, because only those arrive and not the file's name. */
export function soundTypeOf(bytes: Uint8Array): SoundType {
  const start = Buffer.from(bytes.subarray(0, 64)).toString("latin1");
  const [first = 0, second = 0] = bytes;
  if (start.startsWith("ID3")) return type("audio/mpeg", "mp3");
  if (start.startsWith("fLaC")) return type("audio/flac", "flac");
  if (start.startsWith("OggS")) return type("audio/ogg", "ogg");
  if (start.startsWith("RIFF") && start.startsWith("WAVE", 8)) {
    return type("audio/wav", "wav");
  }
  if (start.startsWith("FORM") && start.startsWith("AIF", 8)) {
    return type("audio/aiff", "aiff");
  }
  if (start.startsWith("ftyp", 4)) return type("audio/mp4", "m4a");
  // Raw AAC and MP3 frames start with the same bits, and differ in the layer.
  if (first === 0xff && (second & 0xf6) === 0xf0) {
    return type("audio/aac", "aac");
  }
  if (first === 0xff && (second & 0xe0) === 0xe0) {
    return type("audio/mpeg", "mp3");
  }
  throw new ToolError(
    "invalid_input",
    "The file is not an MP3, M4A, AAC, WAV, AIFF, FLAC or Ogg sound.",
  );
}
