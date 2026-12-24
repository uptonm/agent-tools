import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createServer } from "node:http";
import { soundTypeOf, ToolError } from "@agent-tools/internal";
import type { Address } from "../../client";

export interface HostedSound {
  /** Where the speaker finds it. */
  url: string;
  close(): void;
}

/** This machine's address as the speaker sees it. Picks a route, and sends nothing. */
async function addressTowards(host: string): Promise<string> {
  const socket = createSocket("udp4");
  try {
    socket.connect(9, host);
    await once(socket, "connect");
    return socket.address().address;
  } finally {
    socket.close();
  }
}

/**
 * Serves a sound to one speaker, because speakers only play what they can
 * fetch. Nobody else gets it: the path is random and other machines are
 * turned away.
 */
export async function hostSound(
  bytes: Uint8Array,
  speaker: Address,
): Promise<HostedSound> {
  const type = soundTypeOf(bytes);
  if (!type) {
    throw new ToolError(
      "invalid_input",
      "The file is not an MP3, M4A, AAC, WAV, AIFF, FLAC or Ogg sound.",
    );
  }
  const { mimeType, extension } = type;
  const path = `/${randomBytes(16).toString("hex")}.${extension}`;
  const server = createServer((request, response) => {
    const caller = request.socket.remoteAddress?.replace("::ffff:", "");
    if (caller !== speaker.host || request.url !== path) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "content-type": mimeType,
      "content-length": bytes.byteLength,
      "cache-control": "no-store",
    });
    response.end(request.method === "HEAD" ? undefined : bytes);
  });
  try {
    server.listen(0, await addressTowards(speaker.host));
    await once(server, "listening");
  } catch (cause) {
    throw new ToolError(
      "upstream",
      `The machine at home can't serve the sound to ${speaker.name}.`,
      { cause },
    );
  }
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("A listening server has an address.");
  }
  return {
    url: `http://${address.address}:${address.port}${path}`,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
