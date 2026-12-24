import type { UnifiClient } from "../client";

export const listGuests = async (client: UnifiClient) => ({
  guests: await client.list("stat/authorization"),
});
