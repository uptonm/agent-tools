import {
  AppRefused,
  type InstalledApp,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { z } from "zod";
import {
  type AppCredential,
  createAppClient,
  createDiscordClient,
} from "./client";
import { appFields } from "./connect";

const ISSUER = "https://discord.com";

/**
 * Every permission that a tool needs, by its bit in
 * https://docs.discord.com/developers/topics/permissions. The highest ones
 * don't fit in a number.
 */
const PERMISSION_BITS = {
  "Manage Channels": 4n,
  "Add Reactions": 6n,
  "View Channels": 10n,
  "Send Messages": 11n,
  "Embed Links": 14n,
  "Attach Files": 15n,
  "Read Message History": 16n,
  "Mention Everyone": 17n,
  "Manage Threads": 34n,
  "Create Public Threads": 35n,
  "Send Messages in Threads": 38n,
  "Pin Messages": 51n,
};
const PERMISSIONS = Object.values(PERMISSION_BITS)
  .reduce((all, bit) => all | (1n << bit), 0n)
  .toString();

function credentialOf({ clientId, clientSecret }: Values): AppCredential {
  if (!clientId || !clientSecret) {
    throw new Error("The Discord app isn't complete.");
  }
  return { clientId, clientSecret };
}

export const connection: InstalledApp = {
  kind: "installed",
  // Together they are what the tools get from a connection, too.
  oldFields: ["botToken", "guildId"],

  app: {
    fields: Object.keys(appFields),
    forTools: ["botToken"],

    async check(app) {
      const credential = credentialOf(app);
      if (!/^\d+$/.test(credential.clientId)) {
        throw new AppRefused("The client ID is a number.");
      }
      await createAppClient(credential).check();
      const { id } = await createDiscordClient(app.botToken ?? "").get(
        "/applications/@me",
        z.object({ id: z.string() }),
      );
      if (id !== credential.clientId) {
        throw new AppRefused(
          "The bot token belongs to another app than the client ID.",
        );
      }
    },
  },

  /** Discord only sends a code back when more than `bot` is asked for. `identify` is the least there is. */
  async installPage({ clientId = "" }, { state, redirectUri }) {
    return `https://discord.com/oauth2/authorize?${new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      scope: "bot identify",
      permissions: PERMISSIONS,
      redirect_uri: redirectUri,
      state,
    })}`;
  },

  /**
   * The bot may be in servers that other people added it to. Only the code
   * says which one this user picked: https://docs.discord.com/developers/topics/oauth2#advanced-bot-authorization
   */
  async find(app, answer) {
    if (!answer?.code) return undefined;
    if (answer.issuer !== ISSUER) {
      throw new ToolError(
        "unauthorized",
        "Discord was not connected, because the answer didn't come from Discord. Press Connect again.",
      );
    }
    const guildId = await createAppClient(credentialOf(app)).findGuild(
      answer.code,
      answer.redirectUri,
    );
    return guildId === undefined ? undefined : { guildId };
  },

  managePage: "https://discord.com/channels/@me",
};
