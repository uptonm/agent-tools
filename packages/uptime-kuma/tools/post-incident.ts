import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planIncident, STYLES } from "../operations/change-incidents";
import { page, text } from "./inputs";

export const postIncidentTool = defineKumaChange({
  name: "uptime-kuma_post_incident",
  description:
    "Show an incident on a public Uptime Kuma status page, for everyone who can open it. Up to version 2.0, it replaces the one before. Needs confirm: true.",
  effect: "destructive",
  careful: "Others see it",
  input: z.strictObject({
    title: text().max(200).describe("The title."),
    content: text().max(5000).describe("The text, in Markdown."),
    style: z.enum(STYLES).default("warning").describe("The color."),
    page,
  }),
  action: ({ title, page }) =>
    `show the incident "${title}" on ${page ? `the status page ${page}` : "the status page"}`,
  plan: planIncident,
});
