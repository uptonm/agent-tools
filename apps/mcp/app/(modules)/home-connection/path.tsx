import { ConnectionDiagram } from "@agent-tools/design-kit";
import { Suspense } from "react";
import { TitledCard } from "../../../design/titled-card";
import type { HomeBoxState } from "../../../home-box/state";
import { settings } from "../../../server/settings";
import { askAll } from "./devices";
import styles from "./path.module.css";

/** The way through the tunnel, from what a hello said about it. */
function tunnelOf({ sent, isStarting }: HomeBoxState) {
  if ("reply" in sent) return { state: "ok", label: "Private tunnel" } as const;
  if (isStarting) return { state: "wait", label: "Not open yet" } as const;
  switch (sent.problem) {
    case "tunnel":
    case "no-answer":
      return { state: "off", label: "Tunnel offline" } as const;
    case "access":
      return { state: "off", label: "Refused us" } as const;
    default:
      return { state: "ok", label: "Tunnel" } as const;
  }
}

function serveStatus({ sent, isStarting }: HomeBoxState): string {
  if ("reply" in sent) return "Your machine at home";
  if (isStarting) return "Opens the tunnel by itself";
  switch (sent.problem) {
    case "serve":
      return "agent-tools serve isn't running";
    case "tunnel":
    case "no-answer":
    case "access":
      return "Can't be reached";
    default:
      return "Refused us";
  }
}

/** Each part of the way to the devices, from the outside in. */
export function Path({ home, userId }: { home: HomeBoxState; userId: string }) {
  const { isOnline, isStarting } = home;
  const devices = isOnline
    ? "Checking…"
    : isStarting
      ? "Not yet"
      : "Can't be reached";
  return (
    <TitledCard title="Path" className={styles.path}>
      <Suspense fallback={<Diagram home={home} devices={devices} />}>
        {isOnline ? (
          <Answered home={home} userId={userId} />
        ) : (
          <Diagram home={home} devices={devices} />
        )}
      </Suspense>
    </TitledCard>
  );
}

async function Answered(props: { home: HomeBoxState; userId: string }) {
  const answers = await askAll(props.userId);
  const names = answers.map(({ connector }) => connector.label);
  return (
    <Diagram
      home={props.home}
      devices={names.join(", ") || "None connected yet"}
    />
  );
}

function Diagram({ home, devices }: { home: HomeBoxState; devices: string }) {
  const { machine } = home.box;
  return (
    <ConnectionDiagram
      nodes={[
        {
          icon: "cloud",
          title: "Agent Tools",
          detail: settings().VERCEL_PROJECT_PRODUCTION_URL ?? "This app",
        },
        { icon: "server", title: machine.name, detail: serveStatus(home) },
        { icon: "home", title: "Your devices", detail: devices },
      ]}
      edges={[
        tunnelOf(home),
        { state: home.isOnline ? "ok" : "wait", label: "Home network" },
      ]}
    />
  );
}
