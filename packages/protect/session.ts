import { createHash } from "node:crypto";

export interface Session {
  readonly cookie: string;
  readonly csrfToken: string | undefined;
}

export interface Login {
  readonly address: string;
  readonly username: string;
  readonly password: string;
}

/**
 * Signed-in sessions, in memory only. The console limits how often anyone may
 * sign in, so calls share one. A promise, so calls at the same time do too.
 */
const sessions = new Map<string, Promise<Session>>();

/** Another address or password is another session. Hashed, to keep no password. */
const nameOf = ({ address, username, password }: Login) =>
  createHash("sha256")
    .update(JSON.stringify([address, username, password]))
    .digest("hex");

export function getSession(
  login: Login,
  signIn: () => Promise<Session>,
): Promise<Session> {
  const name = nameOf(login);
  const saved = sessions.get(name);
  if (saved) return saved;
  const session = signIn();
  sessions.set(name, session);
  session.catch(() => forgetSession(login, session));
  return session;
}

/** Only if it's still the one in use, so two calls that find it expired sign in once. */
export function forgetSession(login: Login, session: Promise<Session>): void {
  const name = nameOf(login);
  if (sessions.get(name) === session) sessions.delete(name);
}
