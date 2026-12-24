import { randomUUID } from "node:crypto";
import { connect, createServer } from "node:net";

const HOST = "release-assets.githubusercontent.com";
/** Well after the handshake, and well before the end. */
const CUT_AFTER = 1_000_000;

/**
 * Stands in for where GitHub keeps the files of releases. The real CLI only
 * finds it through a proxy, because its address isn't a setting.
 */
export async function startFakeReleaseStorage(files: {
  key: string;
  cert: string;
}) {
  const stored = new Map<string, { path: string; signature: string }>();
  const state = {
    /** What happens to a download: "stops" ends halfway, and "stalls" goes quiet there. */
    download: "works" as "works" | "stops" | "stalls",
    /** Every address that was asked for. */
    asked: [] as string[],
  };

  const storage = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: { key: Bun.file(files.key), cert: Bun.file(files.cert) },
    idleTimeout: 60,
    fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      state.asked.push(request.url);
      if (request.headers.has("authorization")) {
        return new Response("Two credentials", { status: 400 });
      }
      const file = stored.get(pathname);
      if (!file || searchParams.get("sig") !== file.signature) {
        return new Response("Refused", { status: 618 });
      }
      return new Response(Bun.file(file.path));
    },
  });

  // Only knows the way to the storage. Everything else is refused.
  const proxy = createServer((client) => {
    client.on("error", () => {});
    client.once("data", (head) => {
      if (!head.toString().startsWith(`CONNECT ${HOST}:443 `)) {
        client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      const upstream = connect(Number(storage.port), "127.0.0.1", () => {
        client.write("HTTP/1.1 200 OK\r\n\r\n");
        client.pipe(upstream);
        if (state.download === "works") return void upstream.pipe(client);
        let received = 0;
        upstream.on("data", (chunk) => {
          received += chunk.length;
          if (received < CUT_AFTER) client.write(chunk);
          else if (state.download === "stops") client.destroy();
        });
      });
      upstream.on("error", () => client.destroy());
      client.on("close", () => upstream.destroy());
    });
  });
  await new Promise<void>((resolve) =>
    proxy.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = proxy.address();
  if (!address || typeof address === "string") throw new Error("No port.");

  return {
    state,
    proxy: `http://127.0.0.1:${address.port}`,
    /** Gives out a signed address for a file, as GitHub does. */
    sign(path: string): string {
      const [pathname, signature] = [`/${randomUUID()}`, randomUUID()];
      stored.set(pathname, { path, signature });
      return `https://${HOST}${pathname}?sig=${signature}`;
    },
    async stop() {
      proxy.close();
      await storage.stop(true);
    },
  };
}
