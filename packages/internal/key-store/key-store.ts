/** Every connector. Each tool's name starts with one of these. */
export type Service =
  | "linear"
  | "assistant"
  | "vercel"
  | "discord"
  | "spotify"
  | "uptime-kuma"
  | "graphite"
  | "tts"
  | "google"
  | "github"
  | "cloudflare"
  | "beszel"
  | "unifi"
  | "sonos"
  | "protect"
  | "t3-code";

export interface KeyStore {
  /**
   * What a connector's tools may use, by field: what the user saved, and for
   * a connected service also the connection and what the client needs of the
   * server's app. Use `readFields` for typed values.
   */
  read(userId: string, service: Service): Promise<Record<string, string>>;
}
