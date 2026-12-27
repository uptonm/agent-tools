import { Resolver } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";
import { ToolError } from "@agent-tools/internal";
import ipaddr from "ipaddr.js";

export const MAX_PICTURE = 256 * 1024;
const maxPixels = 2048 * 2048;

export function pictureAddress(value: string) {
  const url = URL.parse(value);
  if (
    url?.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    isIP(url.hostname) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
    /\.(local|internal|localhost|home|lan|onion|arpa)$/.test(url.hostname)
  ) {
    throw new ToolError(
      "invalid_input",
      "Use a public HTTPS picture URL without credentials, a port or a fragment.",
    );
  }
  return url;
}

function publicAddress(address: string) {
  if (isIP(address) !== 4) return false;
  const ip = ipaddr.IPv4.parse(address);
  // ipaddr 1.x doesn't classify benchmark networks or Azure's virtual IP.
  return (
    ip.range() === "unicast" &&
    !ip.match(ipaddr.IPv4.parseCIDR("198.18.0.0/15")) &&
    address !== "168.63.129.16"
  );
}

function download(url: URL, address: string): Promise<Buffer> {
  // Connect directly to the checked address. Keep the hostname for TLS
  // verification and SNI. No redirect handling, ambient credentials or cookies.
  return new Promise((resolve, reject) => {
    const request = get(
      {
        hostname: address,
        servername: url.hostname,
        headers: {
          Host: url.hostname,
          Accept: "image/png, image/jpeg, image/webp",
        },
        path: url.pathname + url.search,
        agent: false,
        signal: AbortSignal.timeout(5000),
      },
      (response) => {
        response.on("error", reject);
        if (
          response.statusCode !== 200 ||
          Number(response.headers["content-length"]) > MAX_PICTURE
        ) {
          response.destroy();
          reject(new Error("Picture unavailable"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_PICTURE) {
            response.destroy();
            reject(new Error("Picture too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    request.on("error", reject);
  });
}

export async function remotePicture(
  value: string,
  resolve = (host: string) =>
    new Resolver({ timeout: 2000, tries: 1 }).resolve4(host),
  read = download,
) {
  const url = pictureAddress(value);
  try {
    const addresses = await resolve(url.hostname);
    const [address] = addresses;
    if (address && addresses.every(publicAddress))
      return await read(url, address);
  } catch {
    // Network exceptions may include the entire URL. Never relay them.
  }
  throw new ToolError(
    "upstream",
    "Could not download a public picture up to 256 KiB. Use a direct HTTPS URL or upload a file.",
  );
}

/** Never pass markup, vector graphics, multi-page images or metadata to a browser. */
export async function pictureData(bytes: Buffer) {
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from("89504e470d0a1a0a", "hex"));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp =
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP";
  if (bytes.length <= MAX_PICTURE && (png || jpeg || webp)) {
    const { default: sharp } = await import("sharp");
    try {
      const image = sharp(bytes, {
        limitInputPixels: maxPixels,
        failOn: "warning",
      });
      const { format, pages } = await image.metadata();
      if (["jpeg", "png", "webp"].includes(format) && (pages ?? 1) === 1) {
        const thumbnail = await image
          .autoOrient()
          .resize(128, 128)
          .webp()
          .toBuffer();
        return `data:image/webp;base64,${thumbnail.toString("base64")}`;
      }
    } catch {
      // Decoder details are untrusted. Report only the accepted input.
    }
  }
  throw new ToolError(
    "invalid_input",
    "Use a valid PNG, JPEG or WebP up to 256 KiB and 4,194,304 pixels.",
  );
}
