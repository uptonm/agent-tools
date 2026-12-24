import type { Event } from "./events";

export type Report = (event: Event) => void;

const indent = (text: string) => text.replaceAll(/^/gm, "      ");

/** What a person reads for an event. */
export function textOf(event: Event): string {
  switch (event.event) {
    case "looking":
      return "Looking at this machine. Nothing is changed yet.";
    case "found": {
      const { state, text, fix } = event;
      return `  ${state}  ${text}${fix ? `\n${indent(fix)}` : ""}`;
    }
    case "planned": {
      const width = Math.max(...event.lines.map(({ name }) => name.length));
      return [
        `\n${event.title}`,
        ...event.lines.map(
          ({ name, text }, index) =>
            `  ${index + 1}. ${name.padEnd(width)}  ${text}`,
        ),
        "",
        ...event.notes,
      ].join("\n");
    }
    case "done":
      return `  done  ${event.text}`;
    case "failed":
      return event.step
        ? `  failed  ${event.step}\n${event.message}`
        : event.message;
    case "approve":
      return `
Open this link on any device and press Connect:
  ${event.link}
Check that the page shows this code: ${event.code}`;
    case "choose":
      return `
Now choose an address for it. ${
        event.isLedOn
          ? 'If that page shows "Go on to Home Connection", press that. Otherwise open this:'
          : "Open this link on any device:"
      }
  ${event.link}${
    event.insteadOf
      ? `\nIt leads to ${event.insteadOf} now, so select Remove Home Connection first.`
      : ""
  }
Under Machine, choose ${event.machine}.`;
    case "waiting":
      return "Waiting until it's online. You can stop with ctrl-c: everything here is done.";
    case "stopping":
      return "\nStopping. If a step is running, it's finished first.";
    case "result":
      return event.text;
  }
}

/** Prints text for a person, or a line of JSON for a program. */
export const createReport =
  (isJson: boolean): Report =>
  (event) =>
    console.log(isJson ? JSON.stringify(event) : textOf(event));
