import {
  AuthCard,
  type AuthCardProps,
  AuthLayout,
} from "@agent-tools/design-kit";

/** A page without the navigation, for one thing to say or to do. */
export const LonePage = (card: AuthCardProps) => (
  <AuthLayout brand={{ name: "Agent Tools", src: "/app-icon.svg" }}>
    <AuthCard {...card} />
  </AuthLayout>
);
