import { Untrusted } from "../../untrusted";
import styles from "./returns-to.module.css";

/** Where the approval of an agent went. Tells more about who it is than its name. */
export function ReturnsTo({ address }: { address: string }) {
  return (
    <div className={styles.address}>
      Returns to <Untrusted text={address} />
    </div>
  );
}
