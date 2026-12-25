import { PublicPage } from "../../design/public-page";
import { pushKeys } from "../../notify/keys";

export const metadata = { title: "Privacy" };

/** The build fails if it ever reads who is asking: anyone may open it. */
export const dynamic = "error";

/**
 * Services that agent-tools is registered with ask for its address. Everything
 * here is what the code does, so change it together with the code: what is
 * saved is in db/schema/, and for how long in db/activity.ts and
 * db/approvals.ts.
 */
export default function Privacy() {
  return (
    <PublicPage title="Privacy">
      <p>
        Agent Tools is a private app that Michael Upton runs for himself. It
        reads and changes things in the services that he connects, only for his
        own agents and scripts. He decides what each agent may do.
      </p>
      <p>
        Keys for those services are saved encrypted. When a change needs his
        yes, the request and its answer are saved encrypted too, and what's in
        them is deleted within a few days.
      </p>
      <p>
        It keeps a log of calls: who called which tool, when, with what, and
        whether it worked. Private and long text is left out, and so is what the
        service answered. When an entry is 30 days old, the next call deletes
        it.
      </p>
      {pushKeys() && (
        <p>
          When he turns on notifications in a browser, the address that they go
          to is saved encrypted. They travel through the push service of Apple,
          Google, Mozilla or Microsoft, which can't read them.
        </p>
      )}
      <p>
        Nothing is sold, and nothing is shared, apart from the services that run
        it: Vercel, Neon and Clerk, and Cloudflare for devices at his home.
      </p>
      <p>
        Did you install its integration on your own Vercel account? Then nothing
        of yours is read, changed or saved. Agent Tools only keeps an
        installation that Michael started himself. You can remove it on Vercel,
        under Integrations.
      </p>
    </PublicPage>
  );
}
