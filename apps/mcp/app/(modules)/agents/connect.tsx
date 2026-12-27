import { CopyField, ExternalLinkButton } from "@agent-tools/design-kit";
import { mcpAddress } from "../../../auth/mcp-address";

import { addToClaude } from "./add-to-claude";
import styles from "./page.module.css";

/** How an agent gets here, in the order that it happens. */
export const Connect = ({ isFirst = false }: { isFirst?: boolean }) => (
  <section>
    {isFirst && <h2>Connect your first agent</h2>}
    <div className={styles.connect}>
      <p>
        Use Muse, Claude, ChatGPT or another MCP client. Check the address
        beside each name before approving access. Agents choose their own names
        and machine agents report their own details in place of an address.
      </p>
      <ol>
        <li>
          <b>Add the MCP server</b>
          <p>Claude shows you what it adds before you approve.</p>
          <div className={styles.add}>
            <ExternalLinkButton href={addToClaude()}>
              Add to Claude
            </ExternalLinkButton>
          </div>
          <p>For other clients, copy this address.</p>
          <CopyField label="Address" value={mcpAddress()} />
        </li>
        <li>
          <b>Sign in with your account</b>
          <p>
            Confirm your identity on the page that opens. The agent still has no
            access.
          </p>
        </li>
        <li>
          <b>Choose permissions in Agents</b>
          <p>
            Open the waiting agent, pick a preset, review its settings and press
            Allow.
          </p>
        </li>
      </ol>
    </div>
  </section>
);
