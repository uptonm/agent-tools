import type { ConnectorService } from "../../catalog/services.generated";

/** Each tool's name starts with its connector or calling-machine service. */
export type Service = ConnectorService | "graphite" | "tts";

export interface KeyStore {
  /**
   * What a connector's tools may use, by field: what the user saved, and for
   * a connected service also the connection and what the client needs of the
   * server's app. Use `readFields` for typed values.
   */
  read(userId: string, service: Service): Promise<Record<string, string>>;
}
