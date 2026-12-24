import { AuthCard, AuthLayout, InlineCode } from "@agent-tools/design-kit";
import { accountInUse } from "../../auth/clerk";
import { AccountButtons } from "../../frame/account-actions";

export const metadata = { title: "Not allowed" };

export default async function NotAllowed() {
  const account = await accountInUse();
  return (
    <AuthLayout brand={{ name: "Agent Tools", src: "/app-icon.svg" }}>
      <AuthCard
        icon="lock"
        title="This account can't use Agent Tools"
        description={
          <>
            Only the owner can. You are signed in as{" "}
            <InlineCode>{account ?? "nobody"}</InlineCode>.
          </>
        }
      >
        <AccountButtons />
      </AuthCard>
    </AuthLayout>
  );
}
