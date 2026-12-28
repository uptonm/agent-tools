import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { settingsVersion } from "../approvals/connection-version";
import { findConnector } from "../calls/check-connector";
import { ownerChange } from "../calls/owner-change";
import { turnOff, turnOn } from "../connect/picks";
import { listSavedFields, setKumaVersionReads } from "../db/key-store";
import { listReposOn } from "../db/repos-on";
import { afterRepoSwitch } from "./switched";

export const updateSettings = ownerChange({
  name: "connectors_update_settings",
  description:
    "Ask the owner to switch a GitHub App repo on or off by numeric ID and exact owner/name, or toggle read-only support for untested Uptime Kuma versions. No changes to sign-ins or grants.",
  effect: "destructive",
  careful: "Changes available resources",
  input: z.strictObject({
    service: z.enum(["github", "uptime-kuma"]),
    setting: z.enum(["repo", "allowUntestedVersion"]),
    resource: z
      .string()
      .regex(/^[1-9][0-9]{0,14}$/)
      .optional()
      .describe("GitHub repo ID."),
    repo: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/)
      .optional(),
    enabled: z.boolean(),
  }),
  action: ({ service, setting, repo, resource, enabled }) =>
    `switch ${service} ${setting} ${repo ? `${repo} (${resource}) ` : ""}${enabled ? "on" : "off"}`,
  async plan(
    { service, setting, resource, repo, enabled },
    { userId, approvedConnection },
  ) {
    const invalid = new ToolError(
      "invalid_input",
      "Choose a GitHub repo with its ID and name, or the Uptime Kuma version switch alone.",
    );
    const { version, githubConnectedAt: connectedAt } =
      await settingsVersion(userId);
    if (approvedConnection && version !== approvedConnection)
      throw new ToolError(
        "not_allowed",
        "The connector changed. Ask for a new approval.",
      );
    if (service === "uptime-kuma") {
      if (setting !== "allowUntestedVersion" || resource || repo) throw invalid;
      const saved = (await listSavedFields(userId)).filter(
        (f) => f.service === "uptime-kuma",
      );
      if (!saved.some((f) => f.field === "address"))
        throw new ToolError("missing_key", "Set up Uptime Kuma first.");
      const before = saved.some((f) => f.field === "allowUntestedVersion");
      return {
        description: `Read untested Uptime Kuma versions changes from ${before ? "on" : "off"} to ${enabled ? "on" : "off"}. Answers may be wrong. Writes to those versions remain blocked.`,
        async apply() {
          await setKumaVersionReads(userId, enabled);
          return { enabled };
        },
      };
    }
    if (setting !== "repo" || !resource || !repo) throw invalid;
    const connector = findConnector("github");
    if (!connector || !connectedAt)
      throw new ToolError("missing_key", "Connect GitHub first.");
    const previous = (await listReposOn(userId))?.find(
      (r) => String(r.id) === resource,
    );
    if (!enabled && previous?.name !== repo)
      throw new ToolError(
        "not_found",
        "Choose a switched-on repo by its exact ID and name.",
      );
    return {
      description: enabled
        ? `Make ${repo} (${resource}) available to all agents with applicable GitHub tools, specs and the queue. GitHub must still show this name and ID in the existing installation.`
        : `Stop access to ${repo} (${resource}) through the repo switch, including specs and pending requests to start plans there.`,
      async apply() {
        if (enabled)
          await turnOn(userId, connector, resource, {
            name: repo,
            connectedAt,
          });
        else await turnOff(userId, connector, resource);
        await afterRepoSwitch(
          userId,
          Number(resource),
          enabled,
          previous?.name,
        );
        return { resource, enabled };
      },
    };
  },
});
