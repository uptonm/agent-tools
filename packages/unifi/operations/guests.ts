import type { UnifiClient } from "../client";
import { FROM_STRANGERS } from "./collections/collection";

export const listGuests = async (client: UnifiClient) => ({
  notice: FROM_STRANGERS,
  guests: await client.list("stat/authorization"),
});
