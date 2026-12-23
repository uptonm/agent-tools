export type Service = "linear";

export interface KeyStore {
  /** Throws a `missing_key` ToolError when this user has no key for the service. */
  get(userId: string, service: Service): Promise<string>;
}
