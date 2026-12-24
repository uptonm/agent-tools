import { Address } from "../../untrusted";
import styles from "./returns-to.module.css";

/** Where the approval of an agent went. Tells more about who it is than its name. */
export const ReturnsTo = ({
  address,
  isWhole,
}: {
  address: string;
  /** For where the owner decides about it: see `Address`. */
  isWhole?: boolean;
}) => (
  <span className={`${styles.address} ${isWhole ? styles.whole : ""}`}>
    <span>Returns to</span> <Address text={address} isWhole={isWhole} />
  </span>
);
