import { createConnection } from "node:net";
import { ToolError } from "@agent-tools/internal";

const TIMEOUT_MS = 25_000;
const MAX_BYTES = 1_000_000;

/** The VM sends one JSON report on connection. Home Connection writes nothing. */
export async function readUsageSocket(address: { host: string; port: number }) {
  const socket = createConnection({
    ...address,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of socket as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > MAX_BYTES) {
        throw new ToolError(
          "upstream",
          "The T3 Code usage report was too large.",
        );
      }
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError(
      "upstream",
      "Home Connection could not read the T3 Code usage socket. Check the address and the usage service on the T3 Code machine.",
    );
  } finally {
    socket.destroy();
  }
  return Buffer.concat(chunks, size).toString("utf8");
}
