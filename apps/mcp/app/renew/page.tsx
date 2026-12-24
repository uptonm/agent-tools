import { wayBack } from "../../renew";
import "../plain.css";
import { Renew } from "./renew";

export const metadata = { title: "One moment" };

/** The same for everyone, so it says nothing about who is signed in. */
export default async function RenewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { to, ask, failed } = await searchParams;
  const firstStep = failed ? "failed" : ask ? "asking" : "renewing";
  return (
    <main className="plain">
      <Renew {...wayBack(to)} firstStep={firstStep} />
    </main>
  );
}
