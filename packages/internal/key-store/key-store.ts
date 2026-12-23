export const SERVICES = ["linear"] as const;
export type Service = (typeof SERVICES)[number];

export interface KeyStore {
  /** Throws a `missing_key` ToolError when this user has no key for the service. */
  get(userId: string, service: Service): Promise<string>;
}
