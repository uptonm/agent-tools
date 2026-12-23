import { auth } from "@clerk/nextjs/server";

export default async function NotAllowed() {
  const { userId } = await auth();
  return (
    <>
      <h1>This account can't use agent-tools</h1>
      <p>
        Only the owner can. You are signed in as <code>{userId}</code>.
      </p>
    </>
  );
}
