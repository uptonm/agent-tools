# Home Connection in a virtual machine

`agent-tools home-connection` makes a user, a service and files as root. So these tests run it for real, on a whole Debian or Ubuntu with systemd, sudo and apt, and never on the machine that you work on. They aren't a part of `bun run check`: they need QEMU, and minutes.

## What is real and what isn't

- **Real:** the compiled CLI, sudo and its password question, systemd, apt with Cloudflare's own signed files, and `serve`, which answers an encrypted request.
- **A stand-in:** the hosted app with its sign-in, the download of a release, and Cloudflare's network. `cloudflared` is installed for real but never reaches Cloudflare.

The virtual machine has no network at all. Cloudflare's files are downloaded once, on your machine, and kept in the folder that you give.

## Run them

1. Install QEMU and `genisoimage`: `apt install qemu-system-x86 qemu-utils genisoimage`. For arm64, `qemu-system-arm` and `qemu-efi-aarch64` too. No root is needed to run them.
2. Download an image, and compare its checksum with the one next to it: Debian's `generic` one, from https://cloud.debian.org/images/cloud/, or Ubuntu's from https://cloud-images.ubuntu.com/.
3. Build the CLI twice, as release 28 and as release 29, which the tests upgrade to:

   ```sh
   sh apps/cli/build.sh --define RELEASE=28 --outfile ~/vm/v28
   ```

4. Run all of them, or name some:

   ```sh
   bun tests/home-connection/vm/run.ts --folder ~/vm/run --image ~/vm/debian-13-amd64.qcow2 \
     --release ~/vm/v28 --release ~/vm/v29 fresh hostile
   ```

The first run takes a few minutes, because it starts the image and saves the running machine in the folder. Each later one goes on from there. For arm64, add `--arch arm64`, with an arm64 image, and a CLI that was built with `--target=bun-linux-arm64`.

One virtual machine takes about 1 GB of memory. On a computer that you share, run one at a time and with a limit: `systemd-run --user --scope -p MemoryMax=1500M -p MemorySwapMax=0`.

## The scenarios

| Name      | What happens                                                                       |
| --------- | ---------------------------------------------------------------------------------- |
| `fresh`   | Nothing is there. Plan, install, a second run, status, logs, uninstall             |
| `repair`  | Parts go missing, and another run repairs them. Then an upgrade, and changed files |
| `reboot`  | The whole machine starts again, and nobody signs in on it                          |
| `by-hand` | The steps of docs/setup.md were done by hand before                                |
| `halfway` | It's killed, interrupted, and cut off, and Cloudflare is down                      |
| `hostile` | Somebody without sudo on the same machine tries to get their own file run as root  |
| `agent`   | No terminal: `--yes`, `--json`, exit codes, and machines where it can't work       |

Everything it finds is a line with `right` or `WRONG`. It ends with an error if one is wrong.
