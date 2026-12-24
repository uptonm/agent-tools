import { expect, test } from "bun:test";
import { discord } from "@agent-tools/discord";
import type { InstalledApp, ToolContext } from "@agent-tools/internal";
import {
  ARCHIVED_THREAD,
  addBot,
  CATEGORY,
  changes,
  countMessages,
  DIRECT_MESSAGES,
  FAKE_BLIND_BOT_TOKEN,
  FAKE_BOT_TOKEN,
  FAKE_DISCORD_APP,
  FAKE_GUILD,
  FAKE_OLD_BOT_TOKEN,
  FORUM,
  GENERAL,
  lastMessage,
  OTHER_BOT_TOKEN,
  OTHER_CHANNEL,
  OTHER_GUILD,
  OTHER_THREAD,
  PRIVATE,
  STEADY,
  STEADY_PINNED,
  THREAD,
  TWINS,
} from "./fake-discord";

const context = (fields: Record<string, string> = {}): ToolContext => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      botToken: FAKE_BOT_TOKEN,
      guildId: FAKE_GUILD,
      ...fields,
    }),
  },
});

async function call(name: string, input: object = {}, fields = {}) {
  const tool = discord.tools.find((each) => each.name === `discord_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, context(fields)) as Promise<any>;
}

const send = (text: string, options: object = {}) =>
  call("send_message", {
    channelId: GENERAL,
    text,
    confirm: true,
    ...options,
  });

/** Makes the change, without waiting for a yes. */
const change = (name: string, input: object, fields = {}) =>
  call(name, { ...input, confirm: true }, fields);

/** What whoever has to confirm it gets to read. */
async function previewOf(name: string, input: object): Promise<string> {
  const before = changes.length;
  const error = await call(name, input).then(
    () => undefined,
    (reason) => reason,
  );
  expect(error).toMatchObject({ code: "confirmation_required" });
  expect(changes).toHaveLength(before);
  return error.preview;
}

/** Fails, and changes nothing. */
async function refusalOf(running: Promise<unknown>) {
  const before = changes.length;
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  expect(changes).toHaveLength(before);
  return `${error?.code}: ${error?.message}`;
}

test("each tool says what it does to the world", () => {
  const namesOf = (effect: string) =>
    discord.tools
      .filter((tool) => tool.effect === effect)
      .map(({ name }) => name.replace("discord_", ""));
  expect(namesOf("read")).toEqual([
    "list_channels",
    "list_threads",
    "get_messages",
    "list_pins",
    "list_emojis",
  ]);
  expect(namesOf("write")).toEqual([
    "send_message",
    "reply_to_message",
    "send_file",
    "add_reaction",
    "create_thread",
    "create_channel",
  ]);
  // Everybody in the server sees the rest.
  const runs = discord.tools.filter(
    ({ effect, alwaysAsks }) => effect !== "read" && !alwaysAsks,
  );
  expect(runs.map(({ name }) => name)).toEqual([
    "discord_add_reaction",
    "discord_remove_reaction",
  ]);
});

test("list_emojis has the server's own that can be used, both ways", async () => {
  expect(await call("list_emojis")).toEqual({
    emojis: [
      { name: "party", emoji: "party:77", inText: "<a:party:77>" },
      { name: "cat", emoji: "cat:79", inText: "<:cat:79>" },
    ],
  });
});

test("list_channels has every channel with its type, and the categories", async () => {
  expect(await call("list_channels")).toEqual({
    server: "Home",
    channels: [
      {
        id: GENERAL,
        name: "general",
        type: "text",
        topic: "Anything",
        category: "A category",
      },
      {
        id: PRIVATE,
        name: "private",
        type: "text",
        topic: null,
        category: null,
      },
      expect.objectContaining({ name: "Voice", type: "voice" }),
      expect.objectContaining({ id: FORUM, name: "ideas", type: "forum" }),
    ],
    categories: [
      { id: CATEGORY, name: "A category" },
      ...TWINS.map((id) => ({ id, name: "Twin" })),
    ],
  });
  const saved = { guildId: "100000000000000009" };
  await expect(call("list_channels", {}, saved)).rejects.toMatchObject({
    code: "not_found",
    message: "Discord: Unknown Guild (10004).",
  });
});

test("get_messages gives the latest first, and older ones on request", async () => {
  const input = { channelId: GENERAL, limit: 2 };
  const { messages } = await call("get_messages", input);
  expect(messages).toEqual([
    {
      id: expect.any(String),
      author: { id: "400000000000000001", username: "ada" },
      isOwn: false,
      content: "Third",
      timestamp: "2026-06-30T00:00:02.000000+00:00",
      editedAt: null,
      replyTo: null,
      threadId: null,
      isPinned: false,
      files: [],
      reactions: [],
    },
    expect.objectContaining({ content: "Second" }),
  ]);
  const older = await call("get_messages", {
    ...input,
    before: messages[1].id,
  });
  expect(older.messages).toMatchObject([{ content: "First" }]);
});

test("a sent message can be read back", async () => {
  const sent = await send("  Hello  ");
  expect(sent).toEqual({
    id: expect.any(String),
    content: "Hello",
    timestamp: expect.any(String),
  });
  const latest = await call("get_messages", { channelId: GENERAL, limit: 1 });
  expect(latest).toMatchObject({ messages: [{ ...sent, isOwn: true }] });
});

test("the question before a message names where it goes, and what it answers", async () => {
  const text = "Hello";
  expect(await previewOf("send_message", { channelId: GENERAL, text })).toBe(
    "Goes to #general.",
  );
  const answer = { channelId: THREAD, replyTo: STEADY, text };
  expect(await previewOf("reply_to_message", answer)).toBe(
    'Goes to the thread "Plans" in #general, as an answer to this:\nFrom ada, 2026-06-30 00:00 UTC: Steady, from Ada',
  );
  const { id } = await change("reply_to_message", answer);
  expect(lastMessage(THREAD)).toMatchObject({ id, notified: ["author"] });
  const { messages } = await call("get_messages", {
    channelId: THREAD,
    limit: 1,
  });
  expect(messages).toMatchObject([{ id, replyTo: STEADY }]);
});

test("a file arrives with its name and its text", async () => {
  const input = {
    channelId: GENERAL,
    file: btoa("Twelve bytes"),
    fileName: "plan.txt",
  };
  await change("send_file", input);
  expect(lastMessage()).toMatchObject({
    content: "",
    attachments: [{ filename: "plan.txt" }],
  });
  await change("send_file", { ...input, text: "Hi @everyone" });
  expect(lastMessage()).toMatchObject({
    content: "Hi @everyone",
    notified: [],
  });
  const { messages } = await call("get_messages", {
    channelId: GENERAL,
    limit: 1,
  });
  expect(messages[0].files).toEqual([
    { name: "plan.txt", url: expect.stringContaining("size=12") },
  ]);
  expect(
    await refusalOf(change("send_file", { ...input, fileName: "../plan.txt" })),
  ).toStartWith("invalid_input:");
});

test("only the bot's own messages can be edited and deleted", async () => {
  const { id: messageId } = await send("Helo");
  const mine = { channelId: GENERAL, messageId };
  expect(await previewOf("edit_message", { ...mine, text: "Hello" })).toMatch(
    /^In #general\.\nNow: From home-bot, .* UTC: Helo\nThen: Hello$/,
  );
  await change("edit_message", { ...mine, text: "Hello @everyone" });
  // An edit may not notify everyone either.
  expect(changes.at(-1)?.body).toMatchObject({
    allowed_mentions: { parse: ["users"] },
  });
  expect(lastMessage()?.content).toBe("Hello @everyone");
  expect(
    await refusalOf(
      change("edit_message", { ...mine, text: "Hello @everyone" }),
    ),
  ).toBe("invalid_input: The message already says that.");

  expect(await previewOf("delete_message", mine)).toContain("Hello @everyone");
  const before = countMessages();
  expect(await change("delete_message", mine)).toEqual({ deleted: messageId });
  expect(countMessages()).toBe(before - 1);
  expect(await refusalOf(change("delete_message", mine))).toBe(
    "not_found: Discord: Unknown Message (10008).",
  );

  const theirs = { channelId: THREAD, messageId: STEADY };
  for (const [name, input] of [
    ["edit_message", { ...theirs, text: "Never" }],
    ["delete_message", theirs],
  ] as const) {
    expect(await refusalOf(change(name, input))).toStartWith(
      "invalid_input: ada sent that message.",
    );
  }
});

test("reactions come and go, also with the server's own emoji", async () => {
  const { id: messageId } = await send("React to this");
  const at = { channelId: GENERAL, messageId };
  const reactions = async () =>
    (await call("get_messages", { channelId: GENERAL, limit: 1 })).messages[0]
      .reactions;
  const party = "party:500000000000000009";
  await change("add_reaction", { ...at, emoji: "👍" });
  await change("add_reaction", { ...at, emoji: `<:${party}>` });
  expect(await reactions()).toEqual([
    { emoji: "👍", count: 1, isOwn: true },
    { emoji: party, count: 1, isOwn: true },
  ]);
  await change("remove_reaction", { ...at, emoji: party });
  expect(await reactions()).toHaveLength(1);
  expect(await previewOf("add_reaction", { ...at, emoji: "👍" })).toContain(
    "React to this",
  );
  await expect(
    change("add_reaction", { ...at, emoji: "thumbsup" }),
  ).rejects.toMatchObject({
    code: "invalid_input",
    message: "Discord: Unknown Emoji (10014).",
  });
});

test("pins can be read, added and taken off", async () => {
  const { id: messageId } = await send("Remember this");
  const at = { channelId: GENERAL, messageId };
  const pins = async () =>
    (await call("list_pins", { channelId: GENERAL })).pins;
  expect(await pins()).toEqual([]);
  expect(await previewOf("pin_message", at)).toContain("Remember this");
  await change("pin_message", at);
  expect(await pins()).toMatchObject([
    { id: messageId, pinnedAt: expect.any(String), content: "Remember this" },
  ]);
  await change("unpin_message", at);
  expect(await pins()).toEqual([]);
  expect(await refusalOf(change("unpin_message", at))).toBe(
    "invalid_input: That message is not pinned.",
  );
  const pinned = { channelId: THREAD, messageId: STEADY_PINNED };
  expect(await refusalOf(change("pin_message", pinned))).toBe(
    "invalid_input: That message is already pinned.",
  );
});

test("threads: the open ones, the archived ones, a new one and its changes", async () => {
  const list = async (input = {}) =>
    (await call("list_threads", input)).threads.map(
      ({ name }: { name: string }) => name,
    );
  expect(await list()).toEqual(["Plans"]);
  expect(await list({ channelId: FORUM })).toEqual([]);
  expect(await list({ channelId: GENERAL, archived: true })).toEqual([
    "Old plans",
  ]);
  expect(await refusalOf(call("list_threads", { archived: true }))).toContain(
    "Send a channelId",
  );

  const fresh = { channelId: GENERAL, name: "Dinner" };
  expect(await previewOf("create_thread", fresh)).toBe(
    "Would start a thread for everyone in #general.",
  );
  const { id } = await change("create_thread", fresh);
  // Without this, Discord makes a private one.
  expect(changes.at(-1)?.body).toEqual({ name: "Dinner", type: 11 });
  expect(await list()).toEqual(["Dinner", "Plans"]);

  const messageId = lastMessage()?.id ?? "";
  await change("create_thread", { ...fresh, messageId });
  expect(changes.at(-1)?.path).toBe(
    `channels/${GENERAL}/messages/${messageId}/threads`.replace(
      "channels/",
      "",
    ),
  );

  const update = { threadId: id, name: "Lunch", archived: true, locked: false };
  expect(await previewOf("update_thread", update)).toBe(
    'Would change the thread "Dinner" in #general: its name from "Dinner" to "Lunch"; it gets archived.',
  );
  expect(await change("update_thread", update)).toMatchObject({
    name: "Lunch",
    isArchived: true,
  });
  expect(await refusalOf(change("update_thread", update))).toBe(
    "invalid_input: The thread is already like that.",
  );
  await change("update_thread", { threadId: ARCHIVED_THREAD, archived: false });
  expect(await list()).toContain("Old plans");
});

test("a thread in a forum starts with a text, and no other does", async () => {
  const post = { channelId: FORUM, name: "An idea" };
  expect(await refusalOf(change("create_thread", post))).toContain(
    "is a forum",
  );
  const { id } = await change("create_thread", { ...post, text: "Look" });
  expect(lastMessage(id)?.content).toBe("Look");
  expect(
    await refusalOf(
      change("create_thread", { ...post, channelId: GENERAL, text: "Look" }),
    ),
  ).toContain("Only a thread in a forum");
  expect(
    await refusalOf(change("create_thread", { ...post, channelId: THREAD })),
  ).toContain("can't have its own threads");
});

test("channels are made and changed, and a category is never guessed", async () => {
  const news = { name: "News", topic: "What's new", category: "a category" };
  expect(await previewOf("create_channel", news)).toBe(
    'Would create the text channel #News in the category "A category".',
  );
  const created = await change("create_channel", news);
  expect(created).toMatchObject({ name: "news", type: "text" });
  expect(await previewOf("create_channel", { name: "news" })).toContain(
    `There is already a #news (${created.id}).`,
  );
  expect(
    await refusalOf(change("create_channel", { ...news, category: "twin" })),
  ).toStartWith('ambiguous: More than one category "twin"');
  expect(
    await refusalOf(change("create_channel", { ...news, category: "Nope" })),
  ).toStartWith('not_found: No category "Nope". There are: A category');

  const update = { channelId: created.id, name: "updates", topic: "" };
  expect(await previewOf("update_channel", update)).toBe(
    `Would change #news.\nName: "news" becomes "updates"\nTopic: "What's new" becomes none`,
  );
  await change("update_channel", update);
  expect(changes.at(-1)?.body).toEqual({ name: "updates", topic: "" });

  expect(
    await refusalOf(change("update_channel", { ...update, channelId: THREAD })),
  ).toContain("Use discord_update_thread");
  expect(
    await refusalOf(change("update_thread", { threadId: GENERAL, name: "x" })),
  ).toContain("Use discord_update_channel");
});

test("a bot from before keeps working, and the new tools say what it lacks", async () => {
  const old = { botToken: FAKE_OLD_BOT_TOKEN };
  await call("get_messages", { channelId: GENERAL }, old);
  await change("send_message", { channelId: GENERAL, text: "Still here" }, old);
  const { id: messageId } = await send("For the old bot");
  const at = { channelId: GENERAL, messageId };
  for (const [name, input, permission] of [
    ["add_reaction", { ...at, emoji: "👍" }, "Add Reactions"],
    ["pin_message", at, "Pin Messages"],
    ["create_thread", { ...at, name: "x" }, "Create Public Threads"],
    ["update_thread", { threadId: THREAD, name: "x" }, "Manage Threads"],
    ["create_channel", { name: "x" }, "Manage Channels"],
    ["update_channel", { channelId: GENERAL, name: "x" }, "Manage Channels"],
    [
      "send_file",
      { channelId: GENERAL, file: btoa("x"), fileName: "x" },
      "Attach Files",
    ],
  ] as const) {
    const refusal = await refusalOf(change(name, input, old));
    expect(refusal).toStartWith("unauthorized: The bot isn't allowed");
    expect(refusal).toContain(`the permission ${permission} there`);
    expect(refusal).toContain("Connect Discord again on the Connectors page");
  }
});

test("nothing is sent without confirmation, and the refusal leaves out the text", async () => {
  const before = countMessages();
  const refused = send("my private words", { confirm: false });
  await expect(refused).rejects.toMatchObject({
    code: "confirmation_required",
    message: expect.not.stringContaining("private words"),
  });
  expect(countMessages()).toBe(before);
});

test("the tools only reach the connected server", async () => {
  const before = countMessages();
  await expect(
    call("list_channels", { guildId: OTHER_GUILD }),
  ).rejects.toMatchObject({ code: "invalid_input" });

  // One answer for them all, so it doesn't say which of these IDs are real.
  const refusal = {
    code: "not_found",
    message:
      "The connected Discord server has no such channel, or the bot can't see it.",
  };
  const UNKNOWN = "200000000000000099";
  const elsewhere = [
    OTHER_CHANNEL,
    OTHER_THREAD,
    DIRECT_MESSAGES,
    PRIVATE,
    UNKNOWN,
  ];
  const message = { messageId: STEADY };
  const inputs: Record<string, object> = {
    list_threads: { archived: true },
    get_messages: {},
    list_pins: {},
    send_message: { text: "Hello" },
    reply_to_message: { replyTo: STEADY, text: "Hello" },
    send_file: { file: btoa("Hello"), fileName: "hello.txt" },
    edit_message: { ...message, text: "Hello" },
    delete_message: message,
    add_reaction: { ...message, emoji: "👍" },
    remove_reaction: { ...message, emoji: "👍" },
    pin_message: message,
    unpin_message: message,
    create_thread: { name: "Hello" },
    update_thread: { name: "Hello" },
    update_channel: { name: "hello" },
  };
  // All but the three that take no ID of a channel.
  expect(Object.keys(inputs)).toHaveLength(discord.tools.length - 3);
  for (const [name, input] of Object.entries(inputs)) {
    const isRead = /^(get|list)_/.test(name);
    for (const id of elsewhere) {
      const place =
        name === "update_thread" ? { threadId: id } : { channelId: id };
      const all = { ...input, ...place, ...(!isRead && { confirm: true }) };
      expect({ name, id, refusal: await refusalOf(call(name, all)) }).toEqual({
        name,
        id,
        refusal: `${refusal.code}: ${refusal.message}`,
      });
    }
  }
  expect(countMessages()).toBe(before);

  // The bot does reach the other server, for whoever connected that one.
  const theirs = { guildId: OTHER_GUILD };
  const contents = async () => {
    const input = { channelId: OTHER_CHANNEL };
    const { messages } = await call("get_messages", input, theirs);
    return messages.map(({ content }: { content: string }) => content);
  };
  expect(await contents()).toEqual(["The plan"]);
  const agreed = { channelId: OTHER_CHANNEL, text: "Agreed" };
  await change("send_message", agreed, theirs);
  expect(await contents()).toEqual(["Agreed", "The plan"]);
  // And it went nowhere else.
  expect(lastMessage(OTHER_CHANNEL)?.content).toBe("Agreed");
  expect(lastMessage(GENERAL)?.content).not.toBe("Agreed");
  await expect(
    call("get_messages", { channelId: GENERAL }, theirs),
  ).rejects.toMatchObject(refusal);
});

test("mass mentions notify nobody unless asked for", async () => {
  const text = "@everyone @here <@&500000000000000001> <@400000000000000001>";
  await send(text);
  expect(lastMessage()).toMatchObject({ content: text, notified: ["users"] });
  await send(text, { allowMassMentions: true });
  expect(lastMessage()?.notified).toEqual(["everyone", "roles", "users"]);
});

test("a refusal says what's wrong", async () => {
  await expect(
    call("list_channels", {}, { botToken: "old" }),
  ).rejects.toMatchObject({
    code: "unauthorized",
    message: "Discord rejected the bot token.",
  });
  // An id goes into the address, so it can't be anything else.
  await expect(
    call("get_messages", { channelId: "../users/@me" }),
  ).rejects.toMatchObject({ code: "invalid_input" });
});

test("the status check names the bot and its server", async () => {
  const names = { bot: "home-bot", server: "Home" };
  expect(await discord.status(context())).toEqual({ ...names, warning: null });
  const blind = context({ botToken: FAKE_BLIND_BOT_TOKEN });
  expect(await discord.status(blind)).toEqual({
    ...names,
    warning: expect.stringContaining("Message Content Intent"),
  });
});

const connection = discord.connection as InstalledApp;
const redirectUri = "https://tools.example.com/connectors/discord/callback";

/** Goes to Discord's page and says yes there. */
async function answerOf(guildId = FAKE_GUILD) {
  const page = await connection.installPage(FAKE_DISCORD_APP, {
    state: "state",
    redirectUri,
  });
  expect(page).not.toContain(FAKE_DISCORD_APP.clientSecret);
  const { code, iss: issuer } = addBot(new URL(page), guildId);
  return { code, issuer, verifier: "", redirectUri };
}

test("Connect takes the server from Discord's own answer", async () => {
  expect(
    await connection.find(FAKE_DISCORD_APP, await answerOf(OTHER_GUILD)),
  ).toEqual({ guildId: OTHER_GUILD });

  // The bot may be in servers that others added it to, so there is no looking for one.
  expect(await connection.find(FAKE_DISCORD_APP)).toBeUndefined();
  const denied = { ...(await answerOf()), code: undefined };
  expect(await connection.find(FAKE_DISCORD_APP, denied)).toBeUndefined();
});

test("Connect refuses an answer that isn't Discord's, and a code that was used", async () => {
  const answer = await answerOf();
  for (const issuer of [undefined, "https://discord.com.example.com"]) {
    await expect(
      connection.find(FAKE_DISCORD_APP, { ...answer, issuer }),
    ).rejects.toMatchObject({
      code: "unauthorized",
      message: expect.stringContaining("didn't come from Discord"),
    });
  }
  // Those didn't use up the code.
  await connection.find(FAKE_DISCORD_APP, answer);
  await expect(connection.find(FAKE_DISCORD_APP, answer)).rejects.toMatchObject(
    { code: "unauthorized", message: expect.stringContaining("Connect again") },
  );
});

test("the server's app is checked before it's saved", async () => {
  const check = (values: object) =>
    connection.app.check({ ...FAKE_DISCORD_APP, ...values });
  await check({});
  for (const [values, message] of [
    [{ clientId: "home-bot" }, "The client ID is a number."],
    [{ clientSecret: "wrong" }, "Discord rejected the app's client ID or"],
    [{ clientId: "600000000000000002" }, "Discord rejected the app's client"],
    [{ botToken: "wrong" }, "Discord rejected the bot token."],
    [{ botToken: OTHER_BOT_TOKEN }, "The bot token belongs to another app"],
  ] as const) {
    await expect(check(values)).rejects.toMatchObject({
      message: expect.stringContaining(message),
    });
  }
});
