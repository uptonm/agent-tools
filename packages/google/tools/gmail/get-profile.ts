import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getProfile } from "../../operations/gmail/profile";

export const getProfileTool = defineGoogleTool("gmail", {
  name: "google_gmail_get_profile",
  description:
    "Get the Gmail address, and how many messages and conversations it has.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => getProfile(client),
});
