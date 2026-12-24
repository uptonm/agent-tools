import type { Event } from "./events";
import type { Present } from "./look/present";
import {
  CLI_FILE,
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  RECORD_FILE,
  SERVICE,
  UNIT_FILE,
  USER,
  USER_FOLDER,
} from "./names";

export type Removal = "service" | "user" | "cloudflared" | "files";

/** What `uninstall` takes away: only what's on the list, and still is as `install` made it. */
export function planRemoval(present: Present): {
  steps: Removal[];
  /** The files to delete, and nothing that a link leads to. */
  files: string[];
  /** What stays, and why. */
  keeps: string[];
} {
  const { record, unit, user, cli, copy, source, keyring, hasOwnTunnel } =
    present;
  if (!record) return { steps: [], files: [], keeps: [] };
  const usesCloudflared = hasOwnTunnel || !record.cloudflared;
  const staysAsSource = source === "changed" || source === "theirs";
  // Without its key, apt would complain about that source from then on.
  const isKeyNeeded = keyring === "ours" && staysAsSource && !usesCloudflared;
  const files = [
    { path: UNIT_FILE, owner: unit },
    { path: CLI_FILE, owner: cli },
    ...(copy ? [{ path: copy, owner: "ours" }] : []),
    // With them, cloudflared goes on getting its updates.
    ...(usesCloudflared
      ? []
      : [
          { path: CLOUDFLARE_SOURCE, owner: source },
          ...(isKeyNeeded
            ? []
            : [{ path: CLOUDFLARE_KEYRING, owner: keyring }]),
        ]),
  ];
  const steps: Removal[] = [];
  if (record.files[UNIT_FILE] && unit !== "missing") steps.push("service");
  if (user === "ours") steps.push("user");
  if (record.cloudflared && !hasOwnTunnel) steps.push("cloudflared");
  return {
    steps: [...steps, "files"],
    files: files
      .filter(({ owner }) => owner === "ours")
      .map(({ path }) => path),
    keeps: [
      ...files
        .filter(({ owner }) => owner === "changed" || owner === "theirs")
        .map(({ path, owner }) =>
          owner === "changed"
            ? `${path}, because somebody changed it`
            : `${path}, because install didn't make it`,
        ),
      ...(isKeyNeeded
        ? [`${CLOUDFLARE_KEYRING}, because ${CLOUDFLARE_SOURCE} needs it`]
        : []),
      ...(user === "theirs"
        ? [`The user ${USER}, because install didn't make it`]
        : []),
      ...(record.cloudflared && hasOwnTunnel
        ? ["cloudflared, because another service here uses it"]
        : []),
    ],
  };
}

/** All that goes, for the user to agree to. */
export function describeRemoval({
  steps,
  files,
  keeps,
}: ReturnType<typeof planRemoval>): Event {
  const names: { [step in Removal]?: { name: string; text: string } } = {
    service: {
      name: "The service",
      text: `${SERVICE}, stopped and switched off`,
    },
    user: {
      name: "Its user",
      text: `${USER}, with ${USER_FOLDER} and the sign-in`,
    },
    cloudflared: { name: "cloudflared", text: "the package" },
  };
  return {
    event: "planned",
    title: "This will be taken away:",
    lines: [
      ...steps.flatMap((step) => names[step] ?? []),
      ...files.map((text) => ({ name: "A file", text })),
      { name: "The list", text: `${RECORD_FILE}, of what was made` },
    ],
    notes: [
      ...(keeps.length > 0
        ? ["This stays:", ...keeps.map((text) => `  ${text}`), ""]
        : []),
      "This needs sudo, which may ask for your password.",
    ],
  };
}
