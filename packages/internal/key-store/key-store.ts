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
  | "beszel"
  | "unifi"
  | "sonos"
  | "protect";

export interface KeyStore {
  /** Everything this user saved for a service, by field. Use `readFields` for typed values. */
  read(userId: string, service: Service): Promise<Record<string, string>>;
}
