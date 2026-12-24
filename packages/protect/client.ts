import {
  type Device,
  isConsoleApp,
  makeSure,
  ToolError,
} from "@agent-tools/internal";
import type { ProtectItem, Recorder } from "./answers";
import {
  type CollectionKey,
  createLocalUserClient,
  LOCAL_USER_API,
  type LocalUserClient,
} from "./local-user";
import {
  createOfficialClient,
  isOfficialCollection,
  type OfficialClient,
} from "./official";

export type { ProtectItem } from "./answers";
export type { CollectionKey, ProtectEvent } from "./local-user";

interface ProtectSettings {
  address: string;
  acceptSelfSigned: string | undefined;
  /** At least one of the two. */
  apiKey: string | undefined;
  user: { username: string; password: string } | undefined;
}

export const isProtect = isConsoleApp(LOCAL_USER_API);
/** For a search, which must not take just any device for a console. */
export const isSurelyProtect = isConsoleApp(LOCAL_USER_API, {
  mustSayConsole: true,
});

/** Protect's two APIs. A connection has one of them or both. */
export interface ProtectClient {
  /** The local user's name, when there is one. */
  readonly username: string | null;
  /** Both are undefined when the user didn't save what they need. */
  readonly official: OfficialClient | undefined;
  readonly localUser: LocalUserClient | undefined;
  recorder(): Promise<Recorder>;
  list(key: CollectionKey): Promise<readonly ProtectItem[]>;
}

const ADD_IT = "in UniFi Protect's settings on the Connectors page.";

/** For what the official API can't do. `toDo` is "read events". */
export function needLocalUser(
  { localUser }: ProtectClient,
  toDo: string,
): LocalUserClient {
  if (localUser) return localUser;
  throw new ToolError(
    "missing_key",
    `An API key isn't enough to ${toDo}. That takes a local user as well: add the username and password ${ADD_IT}`,
  );
}

/** For what only the official API does here. `toDo` is "arm the alarm". */
export function needKey(
  { official }: ProtectClient,
  toDo: string,
): OfficialClient {
  if (official) return official;
  throw new ToolError(
    "missing_key",
    `It takes an API key to ${toDo}: add one ${ADD_IT}`,
  );
}

const NEEDS_LOCAL_USER: Partial<Record<CollectionKey, string>> = {
  doorlocks: "see smart locks",
  groups: "see permission groups",
  ringtones: "see ringtones",
};

/**
 * Reads what a tool needs from whichever API has it. The local user's knows
 * more about each device, so it goes first. Sends no key and no password
 * before Protect answers at the address.
 */
export async function createProtectClient({
  address,
  acceptSelfSigned,
  apiKey,
  user,
}: ProtectSettings): Promise<ProtectClient> {
  const device: Device = { label: "UniFi Protect", address, acceptSelfSigned };
  await makeSure(device, isProtect);
  const client: ProtectClient = {
    username: user?.username ?? null,
    official: apiKey ? createOfficialClient(device, apiKey) : undefined,
    localUser: user ? createLocalUserClient(device, user) : undefined,

    async recorder() {
      if (client.localUser) return (await client.localUser.everything()).nvr;
      return needKey(client, "see the console").recorder();
    },

    async list(key) {
      const { official, localUser } = client;
      if (official && !localUser && isOfficialCollection(key)) {
        return official.list(key);
      }
      const toDo = NEEDS_LOCAL_USER[key] ?? "see that";
      return (await needLocalUser(client, toDo).everything())[key];
    },
  };
  return client;
}
