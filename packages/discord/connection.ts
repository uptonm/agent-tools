import {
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

const PORTAL = "https://discord.com/developers/applications";
const ISSUER = "https://discord.com";

/** View Channels, Send Messages and Read Message History. */
const PERMISSIONS = (1 << 10) | (1 << 11) | (1 << 16);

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
    fields: appFields,
    forTools: ["botToken"],

    steps: ({ connected }) => [
      {
        text: "Pick your app. Or make one with New Application, which accepts Discord's developer terms. Then open OAuth2 and copy the client ID.",
        link: PORTAL,
        hasSecret: false,
      },
      {
        text: "On the same page, under Redirects, add this address and save.",
        copy: connected,
        hasSecret: false,
      },
      {
        text: "Open Bot, turn on Message Content Intent and save. Without it, messages come back empty.",
        hasSecret: false,
      },
      {
        text: "Under OAuth2, select Reset Secret and copy the client secret. An old one stops working.",
        hasSecret: true,
      },
      {
        text: "Under Bot, select Reset Token and copy the bot token. The old one stops working at once, so if something else uses this bot, take the token from there instead.",
        hasSecret: true,
      },
      { text: "Enter all three here.", hasSecret: true },
    ],

    async check(app) {
      const credential = credentialOf(app);
      if (!/^\d+$/.test(credential.clientId)) {
        throw new ToolError("invalid_input", "The client ID is a number.");
      }
      await createAppClient(credential).check();
      const { id } = await createDiscordClient(app.botToken ?? "").get(
        "/applications/@me",
        z.object({ id: z.string() }),
      );
      if (id !== credential.clientId) {
        throw new ToolError(
          "invalid_input",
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
      permissions: String(PERMISSIONS),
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
