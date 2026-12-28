import {
  AuthCard,
  type AuthCardProps,
  AuthLayout,
} from "@agent-tools/design-kit";
import { StandaloneRefresh } from "../frame/freshness";
import styles from "./lone-page.module.css";

/** A page without the navigation, for one thing to say or to do. */
export function LonePage({
  refreshable = true,
  ...card
}: AuthCardProps & { refreshable?: boolean }) {
  const page = (
    <div className={styles.page} data-status-bar="auth">
      <AuthLayout brand={{ name: "Agent Tools", src: "/app-icon.svg" }}>
        <AuthCard {...card} />
      </AuthLayout>
    </div>
  );
  return refreshable ? <StandaloneRefresh>{page}</StandaloneRefresh> : page;
}
