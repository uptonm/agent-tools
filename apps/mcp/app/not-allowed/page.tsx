import { Button } from "@agent-tools/design-kit";
import { accountInUse } from "../../auth/clerk";
import { LonePage } from "../../design/lone-page";
import { AccountButtons, SignedInAs } from "../../frame/account-actions";

export const metadata = { title: "Not allowed" };

export default async function NotAllowed() {
  const account = await accountInUse();
  return (
    <LonePage
      icon="lock"
      title={
        account ? "This account can't use Agent Tools" : "You aren't signed in"
      }
      description={
        <>
          Only the owner can use it.
          {account && <SignedInAs id={account} />}
        </>
      }
    >
      {account ? (
        <AccountButtons />
      ) : (
        <Button href="/" variant="primary" size="touch" block>
          Sign in
        </Button>
      )}
    </LonePage>
  );
}
