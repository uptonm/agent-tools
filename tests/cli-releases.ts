import { createHash } from "node:crypto";
import { chmod } from "node:fs/promises";
import { join } from "node:path";
import { buildCli } from "./cli-binary";
import { PERMISSIONS } from "./fake-github-server";
import { startFakeReleaseStorage } from "./fake-release-storage";
import type { LocalStack } from "./local-stack";

/** The file of a release that this machine needs. */
export const CLI_FILE = `agent-tools-${process.platform}-${process.arch}`;

export const digestOf = async (path: string) =>
  `sha256:${createHash("sha256")
    .update(await Bun.file(path).bytes())
    .digest("hex")}`;

/** Two real releases of the CLI, and a server whose GitHub App can read them. */
export async function createCliReleases(stack: LocalStack) {
  const storage = await startFakeReleaseStorage({
    key: join(stack.folder, "key.pem"),
    cert: stack.clerk.certificate,
  });
  const [v1, v2] = [join(stack.folder, "v1"), join(stack.folder, "v2")];
  await buildCli(v1, undefined, 1);
  await buildCli(v2, undefined, 2);
  await chmod(v1, 0o750);
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  app.isInstalled = true;
  await stack.deploy({ github: { appId: String(app.id), privateKey: pem } });

  async function publish(tag: string, path: string, digest?: string) {
    const file = {
      name: CLI_FILE,
      digest: digest ?? (await digestOf(path)),
      sign: () => storage.sign(path),
    };
    stack.github.publishCli({ tag, files: [file] });
  }

  return {
    storage,
    githubApp: app,
    v1,
    v2,
    publish,
    /** With this, a machine finds the fake storage and trusts it. */
    env: {
      HTTPS_PROXY: storage.proxy,
      NO_PROXY: "127.0.0.1,localhost",
      NODE_EXTRA_CA_CERTS: stack.clerk.certificate,
      CURL_CA_BUNDLE: stack.clerk.certificate,
    },
    /** v2 is the newest again, and downloads work. */
    async reset() {
      storage.state.download = "works";
      storage.state.asked = [];
      await publish("v2", v2);
    },
    stop: () => storage.stop(),
  };
}
