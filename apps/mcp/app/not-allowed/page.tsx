import { InlineCode } from "@agent-tools/design-kit";
import { accountInUse } from "../../auth/clerk";
import { LonePage } from "../../design/lone-page";
import { AccountButtons } from "../../frame/account-actions";

export const metadata = { title: "Not allowed" };

export default async function NotAllowed() {
  const account = await accountInUse();
  return (
    <LonePage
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
    </LonePage>
  );
}
