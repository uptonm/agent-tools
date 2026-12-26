import { AgentPlace } from "../../agent-place";
import styles from "./returns-to.module.css";

/**
 * Where an agent is, on a line of its own under its name. Tells more about who
 * it is than its name.
 */
export const ReturnsTo = ({
  address,
  isWhole,
}: {
  address: string;
  /** For where the owner decides about it: see `Address`. */
  isWhole?: boolean;
}) => (
  <span className={`${styles.address} ${isWhole ? styles.whole : ""}`}>
    <AgentPlace text={address} isWhole={isWhole} isLabelled />
  </span>
);
