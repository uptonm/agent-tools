import { PublicPage } from "../../design/public-page";

export const metadata = { title: "Terms" };

/** The build fails if it ever reads who is asking: anyone may open it. */
export const dynamic = "error";

/** Services that agent-tools is registered with ask for its address. */
export default function Terms() {
  return (
    <PublicPage title="Terms">
      <p>
        Agent Tools is a private app. Michael Upton runs it for himself, and
        only his own account can use it.
      </p>
      <p>
        It reads and changes things in the services that he connects, for his
        own agents and scripts. He decides what each agent may do.
      </p>
      <p>
        If you install its integration on your own account at another service,
        such as Vercel, you get nothing from it.
      </p>
      <p>There is nothing to buy, and it comes without any warranty.</p>
    </PublicPage>
  );
}
