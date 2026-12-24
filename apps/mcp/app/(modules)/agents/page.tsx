import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { mcpAddress } from "../../../auth/mcp-address";
import { connectedConnectors } from "../../../connected";
import {
  disconnectAgent,
  letBackIn,
  listAgents,
  listRefusals,
  setLevel,
  setToolList,
} from "../../../db/agents";
import { offeredConnectors } from "../../../offered";
import { PlainPage } from "../../plain-page";
import { Untrusted } from "../../untrusted";
import { LevelsForm, readLevels, readToolList } from "./levels";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** Who an agent says it is, and what tells more: where the approval went. */
function Identity({ name, returnsTo }: { name: string; returnsTo: string }) {
  return (
    <>
      <Untrusted text={name} />
      <small>
        Returns to <Untrusted text={returnsTo} />
      </small>
    </>
  );
}

async function save(form: FormData) {
  "use server";
  const userId = await requireOwner();
  // All of it before the first change, so a refused form changes nothing.
  const agentId = idIn(form);
  const levels = readLevels(form);
  const toolList = readToolList(form);
  for (const [service, level] of levels) {
    await setLevel(userId, agentId, service, level);
  }
  await setToolList(userId, agentId, toolList);
  revalidatePath("/agents");
}

async function disconnect(form: FormData) {
  "use server";
  await disconnectAgent(await requireOwner(), idIn(form));
  revalidatePath("/agents");
}

async function reconnect(form: FormData) {
  "use server";
  await letBackIn(await requireOwner(), idIn(form));
  revalidatePath("/agents");
}

export const metadata = { title: "Agents" };

export default async function Agents() {
  const userId = await requireOwner();
  const [agents, refusals, offered, connected] = await Promise.all([
    listAgents(userId),
    listRefusals(userId),
    offeredConnectors(userId),
    connectedConnectors(userId),
  ]);
  /** Not the ones that got in later. */
  const stillOut = refusals.filter(
    ({ clientId, lastTriedAt }) =>
      !agents.some(
        (agent) =>
          agent.clientId === clientId &&
          agent.lastSeenAt &&
          agent.lastSeenAt > lastTriedAt,
      ),
  );
  return (
    <PlainPage title="Agents">
      <p>
        To connect an agent, such as Muse, Claude or ChatGPT, tell it to use the
        MCP server at <code>{mcpAddress()}</code>. It opens a page where you
        sign in and approve it. A new agent may look at everything and change
        nothing.
      </p>
      <p>
        An agent chooses its own name, and anyone can choose any name. Go by the
        address next to it: that's where your approval went.
      </p>
      {agents.map((agent) => (
        <section key={agent.id}>
          <h2>
            <Identity {...agent} />
          </h2>
          <p>
            Here since {agent.approvedAt.toISOString()}. Last seen{" "}
            {agent.lastSeenAt?.toISOString() ?? "never"}.
          </p>
          {agent.disconnectedAt ? (
            <>
              <p>
                Disconnected {agent.disconnectedAt.toISOString()}. It stays out
                until you let it back in, even if you approve it at sign-in
                again. It then starts over, with every service on Read.
              </p>
              <form action={reconnect}>
                <input type="hidden" name="id" value={agent.id} />
                <button type="submit">Let it back in</button>
              </form>
            </>
          ) : (
            <>
              <LevelsForm
                agentId={agent.id}
                levels={agent.levels}
                toolList={agent.toolList}
                offered={offered}
                connected={connected}
                save={save}
              />
              <form action={disconnect}>
                <input type="hidden" name="id" value={agent.id} />
                <button type="submit">Disconnect</button>
              </form>
            </>
          )}
        </section>
      ))}
      {stillOut.length > 0 && (
        <>
          <h2>Couldn't connect</h2>
          {stillOut.map((refusal) => (
            <section key={refusal.clientId}>
              <h3>
                <Identity {...refusal} />
              </h3>
              <p>
                Tried on {refusal.lastTriedAt.toISOString()} and got nothing.
                You approved it, but its sign-in{" "}
                {refusal.issuedFor
                  ? "is for another server:"
                  : "doesn't say which server it's for. The agent has to send this server's address as `resource` when it signs in."}
              </p>
              {refusal.issuedFor && <Untrusted text={refusal.issuedFor} />}
              Client ID: <Untrusted text={refusal.clientId} />
            </section>
          ))}
        </>
      )}
    </PlainPage>
  );
}
