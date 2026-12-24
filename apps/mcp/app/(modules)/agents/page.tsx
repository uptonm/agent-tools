import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { mcpAddress } from "../../../auth/mcp-address";
import { connectedConnectors } from "../../../connected";
import {
  allowAgent,
  disconnectAgent,
  listAgents,
  listRefusals,
  resetLevels,
  setLevels,
  setToolList,
} from "../../../db/agents";
import { offeredConnectors } from "../../../offered";
import { PlainPage } from "../../plain-page";
import { Untrusted } from "../../untrusted";
import { Defaults, LevelsForm, readLevels, readToolList } from "./levels";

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
  await setLevels(userId, agentId, levels);
  await setToolList(userId, agentId, toolList);
  revalidatePath("/agents");
}

async function disconnect(form: FormData) {
  "use server";
  await disconnectAgent(await requireOwner(), idIn(form));
  revalidatePath("/agents");
}

/** The form only says which agent. What it gets is worked out when the press arrives. */
async function allow(form: FormData) {
  "use server";
  await allowAgent(await requireOwner(), idIn(form));
  revalidatePath("/agents");
}

async function reset(form: FormData) {
  "use server";
  await resetLevels(await requireOwner(), idIn(form));
  revalidatePath("/agents");
}

/** One press, for one agent. */
function AgentButton({
  id,
  action,
  children,
}: {
  id: string;
  action(form: FormData): Promise<void>;
  children: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit">{children}</button>
    </form>
  );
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
  const isWaiting = ({ allowedAt, disconnectedAt }: (typeof agents)[number]) =>
    !allowedAt && !disconnectedAt;
  const waiting = agents.filter(isWaiting);
  const known = agents.filter((agent) => !isWaiting(agent));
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
        sign in and approve it. Then it waits here, and can't use anything until
        you allow it.
      </p>
      <p>
        An agent chooses its own name, and anyone can choose any name. Go by the
        address next to it: that's where your approval went.
      </p>
      {waiting.length > 0 && <h2>Waiting for you</h2>}
      {waiting.map((agent) => (
        <section key={agent.id}>
          <h3>
            <Identity {...agent} />
          </h3>
          <p>
            Signed in with your account on {agent.approvedAt.toISOString()}. If
            you didn't just connect it yourself, don't allow it.
          </p>
          <p>Once you allow it, it gets:</p>
          <Defaults offered={offered} connected={connected} />
          <div className="decision">
            <AgentButton id={agent.id} action={allow}>
              Allow
            </AgentButton>
            <AgentButton id={agent.id} action={disconnect}>
              Don't allow
            </AgentButton>
          </div>
        </section>
      ))}
      {known.map((agent) => (
        <section key={agent.id}>
          <h2>
            <Identity {...agent} />
          </h2>
          <p>
            {agent.allowedAt
              ? `Allowed on ${agent.allowedAt.toISOString()}.`
              : "Never allowed."}{" "}
            Last seen {agent.lastSeenAt?.toISOString() ?? "never"}.
          </p>
          {agent.disconnectedAt ? (
            <>
              <p>
                Disconnected {agent.disconnectedAt.toISOString()}. It stays out
                until you let it back in, even if you approve it at sign-in
                again. It then starts over with the defaults:
              </p>
              <Defaults offered={offered} connected={connected} />
              <AgentButton id={agent.id} action={allow}>
                Let it back in
              </AgentButton>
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
              <details>
                <summary>Back to the defaults</summary>
                <p>It then has this, whatever you chose before:</p>
                <Defaults offered={offered} connected={connected} />
                <AgentButton id={agent.id} action={reset}>
                  Back to the defaults
                </AgentButton>
              </details>
              <AgentButton id={agent.id} action={disconnect}>
                Disconnect
              </AgentButton>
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
