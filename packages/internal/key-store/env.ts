import { ToolError } from "../errors";
import type { KeyStore, Service } from "./key-store";

const VARIABLES: Record<Service, string> = {
  linear: "LINEAR_API_KEY",
};

/** Environment settings hold one person's keys, so only that person can read them. */
export function createEnvKeyStore(ownerId: string): KeyStore {
  return {
    async get(userId, service) {
      const variable = VARIABLES[service];
      const key = userId === ownerId ? process.env[variable] : undefined;
      if (!key) {
        throw new ToolError(
          "missing_key",
          `No ${service} key for this user. Set ${variable}.`,
        );
      }
      return key;
    },
  };
}
