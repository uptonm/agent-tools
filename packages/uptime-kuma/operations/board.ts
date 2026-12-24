import type { KumaSettings } from "../client";
import type { Beat } from "./beats";
import type { Certificate } from "./certificate";
import type { Maintenance } from "./maintenance";
import { readSignedIn } from "./signed-in";
import { type Incident, readStatusPage } from "./status-page";

export interface Monitor {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  readonly type: string | null;
  readonly url: string | null;
  readonly certExpiryDays: number | null;
  readonly validCert: boolean | null;
  /** Null from the public page, which doesn't say. */
  readonly paused: boolean | null;
}

/** Everything one read of Kuma gives, whichever way it was read. */
export interface Board {
  readonly slug: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly published: boolean;
  readonly showCertificateExpiry: boolean;
  readonly groups: readonly {
    readonly id: number | null;
    readonly name: string;
    readonly monitors: readonly Monitor[];
  }[];
  readonly incidents: readonly Incident[];
  readonly maintenances: readonly Maintenance[];
  /** By monitor id, oldest first. */
  readonly beats: ReadonlyMap<string, readonly Beat[]>;
  /** Percent over 24 hours, by monitor id. */
  readonly uptime: ReadonlyMap<string, number>;
  /** Null from the public page, which doesn't have them. */
  readonly certificates: readonly Certificate[] | null;
  /** The public page is cached, so it can be five minutes behind. */
  readonly isCached: boolean;
  /** Kuma was too slow, so some monitors have no state here. */
  readonly isPartial: boolean;
}

export const readBoard = (settings: KumaSettings): Promise<Board> =>
  settings.mode === "signed-in"
    ? readSignedIn(settings)
    : readStatusPage(settings);

/** How current an answer is. Every tool includes it. */
export function freshnessOf({ beats, isCached, isPartial }: Board) {
  const times = [...beats.values()].flat().flatMap(({ at }) => at ?? []);
  return {
    cachedTransport: isCached,
    newestBeatAt: times.sort().at(-1) ?? null,
    ...(isPartial && { partial: true }),
  };
}
