import { CopyField, ExternalLinkButton } from "@agent-tools/design-kit";
import { mcpAddress } from "../../../auth/mcp-address";
import { TitledCard } from "../../../design/titled-card";
import { addToClaude } from "./add-to-claude";
import styles from "./page.module.css";

/** How an agent gets here, in the order that it happens. */
export const Connect = ({ isFirst = false }: { isFirst?: boolean }) => (
  <TitledCard title={isFirst ? "Connect your first agent" : "Connect an agent"}>
    <div className={styles.connect}>
      <p>
        Muse, Claude, ChatGPT, or anything else that can use an MCP server. An
        agent chooses its own name, so go by the address next to it: that's
        where your approval went. One that signed in from a machine has no
        address. What's next to it is what it says about itself.
      </p>
      <ol>
        <li>
          <b>Give it this address</b>
          <p>For Claude, one button does it. Claude shows you what it adds.</p>
          <div className={styles.add}>
            <ExternalLinkButton href={addToClaude()}>
              Add to Claude
            </ExternalLinkButton>
          </div>
          <p>For all others, copy it.</p>
          <CopyField label="Address" value={mcpAddress()} />
        </li>
        <li>
          <b>Sign in and approve it</b>
          <p>A page for that opens. It only says who the agent is.</p>
        </li>
        <li>
          <b>Come back here</b>
          <p>
            It waits here and can do nothing yet. Pick a preset, change what you
            like, and press Allow.
          </p>
        </li>
      </ol>
    </div>
  </TitledCard>
);
