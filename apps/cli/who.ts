import { getWho } from "./hosted-app";
import { namedAgent } from "./named-agent";
import { readLogin, savedAgents } from "./saved-login";

const STATES = {
  waiting: "Its owner hasn't allowed it yet, so it can't use any tool.",
  paused: "Its owner paused it, so it can't use any tool now.",
  allowed: "",
} as const;

/**
 * `agent-tools who`: who a call from here is from. The hosted app says it, by
 * the sign-in alone. A call that names an agent never asks with another one.
 */
export async function who(): Promise<void> {
  const login = await readLogin();
  if (!login) {
    const [first] = savedAgents();
    // An agent whose app doesn't name it lands here. It hears how to name itself before it hears of `login`.
    const ways = [
      ...(first ? [[`As ${first}`, `agent-tools --as ${first} who`]] : []),
      ["For an agent", "agent-tools agent add <name>"],
      ["For yourself", "agent-tools login"],
    ];
    const width = Math.max(...ways.map(([way = ""]) => way.length));
    console.log(
      [
        first
          ? "This call names no agent, and this machine has no sign-in of its own."
          : "Nobody is signed in on this machine.",
        ...ways.map(([way = "", how]) => `  ${way.padEnd(width)}   ${how}`),
      ].join("\n"),
    );
    return;
  }
  const found = await getWho(login);
  if (found.is === "owner") {
    console.log(`This call is from the owner, on ${found.machine}.`);
    const named = namedAgent() ?? login.agent;
    if (named) {
      // Only when the file says one thing and the app another.
      console.log(`It isn't from ${named}: the sign-in here is the owner's.`);
    }
    return;
  }
  if (found.is === "home-connection") {
    console.log(
      `This call is from Home Connection on ${found.machine}. It can't use tools.`,
    );
    return;
  }
  const { name, machine, runsAs, state } = found;
  if (found.unnamed) {
    // The owner may sit here themselves, so it says where they change it.
    console.log(
      `This call is from Unnamed on ${machine}: this machine's own sign-in, which doesn't count as its owner.`,
    );
    if (STATES[state]) console.log(STATES[state]);
    else if (found.page) {
      console.log(`It may do what its owner picked at ${found.page}`);
    }
    const named = namedAgent() ?? login.agent;
    if (named) console.log(`It isn't from ${named}.`);
    return;
  }
  console.log(`This call is from ${name} on ${machine}, as ${runsAs}.`);
  if (STATES[state]) console.log(STATES[state]);
}
