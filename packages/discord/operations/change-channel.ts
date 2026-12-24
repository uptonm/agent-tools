import {
  describeChanges,
  type Plan,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import type { DiscordContext } from "../connect";
import {
  CATEGORY,
  type Channel,
  channelSchema,
  isThread,
  kindOf,
  TEXT,
} from "./channel";
import { checkChannel } from "./check-channel";
import { readChannels } from "./list-channels";

const NEEDS = "Manage Channels";

const channelRow = (channel: Channel) => ({
  id: channel.id,
  name: channel.name,
  type: kindOf(channel),
  topic: channel.topic,
});

/** By its ID or its exact name. */
function findCategory(channels: readonly Channel[], ref: string): Channel {
  const categories = channels.filter(({ type }) => type === CATEGORY);
  const wanted = ref.toLowerCase();
  const found = categories.filter(
    ({ id, name }) => id === ref || name?.toLowerCase() === wanted,
  );
  const [category, ...others] = found;
  if (category && others.length === 0) return category;
  const name = (each: Channel) => `${each.name} (${each.id})`;
  throw category
    ? new ToolError(
        "ambiguous",
        `More than one category "${ref}": ${found.map(name).join(", ")}. Send the ID.`,
      )
    : new ToolError(
        "not_found",
        `No category "${ref}". There are: ${categories.map(name).join(", ") || "none"}.`,
      );
}

interface NewChannel {
  name: string;
  topic?: string | undefined;
  category?: string | undefined;
}

export async function planChannel(
  context: DiscordContext,
  { name, topic, category }: NewChannel,
): Promise<Plan> {
  const channels = await readChannels(context);
  const parent = category && findCategory(channels, category);
  const twin = channels.find(
    (each) =>
      each.type !== CATEGORY && each.name?.toLowerCase() === name.toLowerCase(),
  );
  return {
    description: [
      `Would create the text channel #${name} ${parent ? `in the category "${parent.name}"` : "outside of any category"}.`,
      ...(twin ? [`There is already a #${twin.name} (${twin.id}).`] : []),
    ].join("\n"),
    async apply() {
      const created = await context.client.change(
        `/guilds/${pathPart(context.guildId)}/channels`,
        {
          body: {
            name,
            type: TEXT,
            ...(topic && { topic }),
            ...(parent && { parent_id: parent.id }),
          },
          needs: NEEDS,
        },
        channelSchema,
      );
      return channelRow(created);
    },
  };
}

interface ChannelChanges {
  channelId: string;
  name?: string | undefined;
  topic?: string | undefined;
}

export async function planChannelUpdate(
  context: DiscordContext,
  { channelId, name, topic }: ChannelChanges,
): Promise<Plan> {
  const channel = await checkChannel(context, channelId);
  if (isThread(channel)) {
    throw new ToolError(
      "invalid_input",
      `"${channel.name}" is a thread, not a channel. Use discord_update_thread for it.`,
    );
  }
  const changes = describeChanges([
    { name: "Name", before: channel.name, after: name },
    { name: "Topic", before: channel.topic, after: topic },
  ]);
  if (changes.length === 0) {
    throw new ToolError("invalid_input", "The channel is already like that.");
  }
  return {
    description: `Would change #${channel.name}.\n${changes.join("\n")}`,
    async apply() {
      const updated = await context.client.change(
        `/channels/${pathPart(channelId)}`,
        { method: "PATCH", body: { name, topic }, needs: NEEDS },
        channelSchema,
      );
      return channelRow(updated);
    },
  };
}
