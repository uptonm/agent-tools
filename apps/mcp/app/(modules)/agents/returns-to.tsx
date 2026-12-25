import { isCliPlace } from "../../../db/sign-ins";
import { Address } from "../../untrusted";
import styles from "./returns-to.module.css";

/** Before what an agent on a machine says about where it runs. Nobody vouches for it, so it's never "is". */
export const SAYS_IT_IS = "Says it's";

/**
 * Where the approval of an agent went. Tells more about who it is than its
 * name. An agent that signed in with the CLI on a machine has no such address:
 * there it's the machine and the user that it says it runs as, which it chose
 * like its name.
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
    <span>{isCliPlace(address) ? SAYS_IT_IS : "Returns to"}</span>{" "}
    <Address text={address} isWhole={isWhole} />
  </span>
);
