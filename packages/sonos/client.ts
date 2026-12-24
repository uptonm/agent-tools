import { createSocket } from "node:dgram";
import { ToolError } from "@agent-tools/internal";
import type { z } from "zod";
import {
  explainFault,
  readAnswer,
  type SoapArguments,
  type SonosService,
  soapRequest,
} from "./soap";
import { addressesIn } from "./subnet";
import { parseXml } from "./xml";

const PORT = 1400;
const DESCRIPTION = "/xml/device_description.xml";
const ANSWER_TIMEOUT_MS = 8_000;
/** Enough for a speaker on the same network, without waiting long on the empty addresses. */
const SCAN_TIMEOUT_MS = 600;
const SCANS_AT_ONCE = 64;
const MULTICAST = { address: "239.255.255.250", port: 1900 };
const MULTICAST_TRIES = 3;
const MULTICAST_WAIT_MS = 1_000;

const MAYBE_DONE = " It may still have done it, so check before trying again.";

/** As much of a speaker as it takes to call it. */
export interface Address {
  readonly name: string;
  /** An IPv4 address. */
  readonly host: string;
}

export interface SonosClient {
  /** The address of any speaker. Each one knows the whole household. */
  findAnySpeaker(): Promise<string>;
  /** Calls one action of a speaker and checks its answer. Never tries twice. */
  call<Schema extends z.ZodType>(
    speaker: Address,
    service: SonosService,
    action: string,
    args: SoapArguments,
    answer: Schema,
  ): Promise<z.output<Schema>>;
  /** Calls an action that has nothing to say. */
  tell(
    speaker: Address,
    service: SonosService,
    action: string,
    args?: SoapArguments,
  ): Promise<void>;
  /** What the speaker says about its own hardware. */
  describe<Schema extends z.ZodType>(
    speaker: Address,
    answer: Schema,
  ): Promise<z.output<Schema>>;
}

async function isSpeaker(host: string): Promise<boolean> {
  try {
    const response = await fetch(`http://${host}:${PORT}${DESCRIPTION}`, {
      signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
      redirect: "error",
    });
    // Other things can answer on this port too.
    return response.ok && (await response.text()).includes("Sonos");
  } catch {
    return false;
  }
}

/** Asks every address, many at a time, until one is a speaker. */
async function scan(addresses: string[]): Promise<string | undefined> {
  const queue = addresses.values();
  let found: string | undefined;
  const lookUntilFound = async () => {
    for (const host of queue) {
      if (found) return;
      if (await isSpeaker(host)) found ??= host;
    }
  };
  await Promise.all(Array.from({ length: SCANS_AT_ONCE }, lookUntilFound));
  return found;
}

/** Asks the local network with SSDP, and takes the first speaker to answer. */
function shout(): Promise<string | undefined> {
  const question = [
    "M-SEARCH * HTTP/1.1",
    `HOST: ${MULTICAST.address}:${MULTICAST.port}`,
    'MAN: "ssdp:discover"',
    "MX: 1",
    "ST: urn:schemas-upnp-org:device:ZonePlayer:1",
    "\r\n",
  ].join("\r\n");
  return new Promise((resolve) => {
    const socket = createSocket("udp4");
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (host?: string) => {
      clearTimeout(timer);
      socket.close();
      resolve(host);
    };
    const ask = () => {
      if (tries++ === MULTICAST_TRIES) return finish();
      // A failed send is one unanswered try.
      socket.send(question, MULTICAST.port, MULTICAST.address, () => {});
      timer = setTimeout(ask, MULTICAST_WAIT_MS);
    };
    socket.on("message", (message, { address }) => {
      if (message.includes("ZonePlayer")) finish(address);
    });
    socket.once("error", () => finish());
    socket.bind(0, ask);
  });
}

/**
 * The only file that talks to the speakers. `subnet` says where to look for
 * them. Without it they must be on the same network as this machine.
 */
export function createSonosClient(subnet: string | undefined): SonosClient {
  async function request(
    speaker: Address,
    path: string,
    init: RequestInit = {},
    caution = "",
  ) {
    try {
      const response = await fetch(`http://${speaker.host}:${PORT}${path}`, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
      });
      return { ok: response.ok, text: await response.text() };
    } catch (cause) {
      throw new ToolError(
        "upstream",
        `${speaker.name} did not answer.${caution}`,
        { cause },
      );
    }
  }

  function check<Schema extends z.ZodType>(
    { name }: Address,
    schema: Schema,
    answer: unknown,
  ): z.output<Schema> {
    const parsed = schema.safeParse(answer);
    if (parsed.success) return parsed.data;
    throw new ToolError("upstream", `${name} sent an unexpected response.`, {
      cause: parsed.error,
    });
  }

  async function send(
    speaker: Address,
    service: SonosService,
    action: string,
    args: SoapArguments,
  ): Promise<unknown> {
    const { path, headers, body } = soapRequest(service, action, args);
    const { ok, text } = await request(
      speaker,
      path,
      { method: "POST", headers, body },
      /^(Get|List|Browse)/.test(action) ? "" : MAYBE_DONE,
    );
    if (!ok) {
      throw new ToolError(
        "upstream",
        `${speaker.name} refused ${action}: ${explainFault(text)}.`,
      );
    }
    const answer = readAnswer(text, action);
    if (answer !== undefined) return answer;
    throw new ToolError(
      "upstream",
      `${speaker.name} sent an unexpected response to ${action}.`,
    );
  }

  return {
    async findAnySpeaker() {
      const host = subnet ? await scan(addressesIn(subnet)) : await shout();
      if (host) return host;
      throw new ToolError(
        "upstream",
        subnet
          ? `No Sonos speaker answers at ${subnet}. Check the subnet on the Connectors page.`
          : "No Sonos speaker answers on the network of the machine at home. If they are on another one, add its subnet on the Connectors page.",
      );
    },
    async call(speaker, service, action, args, answer) {
      return check(speaker, answer, await send(speaker, service, action, args));
    },
    async tell(speaker, service, action, args = {}) {
      await send(speaker, service, action, args);
    },
    async describe(speaker, answer) {
      const { ok, text } = await request(speaker, DESCRIPTION);
      return check(speaker, answer, ok ? parseXml(text) : undefined);
    },
  };
}
