import { CLOUDFLARE_KEY } from "../../cloudflare-key";
import {
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  CLOUDFLARE_SOURCE_TEXT,
} from "../../names";
import { runSystem } from "../../system-program";
import { makeFile, note } from "../notes";
import { stopSignal } from "../stop";

const APT = "/usr/bin/apt-get";
const PATIENTLY = [
  // A new machine is often busy with its first updates.
  ...["-o", "DPkg::Lock::Timeout=300"],
  ...["-o", "Acquire::Retries=2"],
  ...["-o", "Acquire::https::Timeout=30"],
];

/**
 * Installs cloudflared from Cloudflare's own packages. apt checks them with the
 * key that's in our code. From then on, they're updated with the rest of the system.
 */
export async function makeCloudflared(): Promise<string> {
  await makeFile(CLOUDFLARE_KEYRING, CLOUDFLARE_KEY);
  await makeFile(CLOUDFLARE_SOURCE, CLOUDFLARE_SOURCE_TEXT);
  // apt may be interrupted: once it has started to install, it goes on to the end by itself.
  // Only this source: another one that's broken is none of our business.
  await runSystem(
    APT,
    [
      ...PATIENTLY,
      ...["-o", `Dir::Etc::sourcelist=${CLOUDFLARE_SOURCE}`],
      ...["-o", "Dir::Etc::sourceparts=-"],
      ...["-o", "APT::Get::List-Cleanup=0"],
      ...["-o", "APT::Update::Error-Mode=any"],
      "update",
    ],
    stopSignal,
  );
  await note({ cloudflared: true });
  await runSystem(
    APT,
    [
      ...PATIENTLY,
      ...["--yes", "--no-install-recommends", "install", "cloudflared"],
    ],
    stopSignal,
  );
  // biome-ignore lint/suspicious/noTemplateCurlyInString: dpkg-query fills it in.
  const format = "--showformat=${Version}";
  const version = await runSystem("/usr/bin/dpkg-query", [
    "--show",
    format,
    "cloudflared",
  ]);
  return `cloudflared ${version}`;
}
