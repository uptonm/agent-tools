import { Button } from "@agent-tools/design-kit";
import { accountInUse } from "../../auth/clerk";
import { LonePage } from "../../design/lone-page";
import {
  AccountButtons,
  SignedInAs,
  SignOutButton,
} from "../../frame/account-actions";

export const metadata = { title: "Not allowed" };

export default async function NotAllowed() {
  const account = await accountInUse();
  if (!account) {
    return (
      <LonePage
        icon="lock"
        title="You aren't signed in"
        description="Only the owner can use it."
      >
        <Button href="/" variant="primary" size="touch" block>
          Sign in
        </Button>
      </LonePage>
    );
  }
  if (!account.isTheirOwn) {
    return (
      <LonePage
        icon="lock"
        title="This sign-in can't use Agent Tools"
        description="Someone else, or an agent, was signed in as this account. Only the owner can use it, after signing in themselves."
      >
        <SignOutButton />
      </LonePage>
    );
  }
  return (
    <LonePage
      icon="lock"
      title="This account can't use Agent Tools"
      description={
        <>
          Only the owner can use it.
          <SignedInAs id={account.id} />
        </>
      }
    >
      <AccountButtons />
    </LonePage>
  );
}
