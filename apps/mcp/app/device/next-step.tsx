const HOME_CONNECTION = "home-connection";

/** Where the link that the owner opened leads on to, once the machine is connected. */
export type Next = typeof HOME_CONNECTION | undefined;

export const readNext = (value: unknown): Next =>
  value === HOME_CONNECTION ? value : undefined;

/** Keeps it from one step to the one after. */
export const NextField = ({ next }: { next: Next }) =>
  next && <input type="hidden" name="for" value={next} />;

/** Where the owner lets in an agent that asks, instead of a machine. */
export const agentPathOf = (requestId: string) => `/agents/add/${requestId}`;

export const pathOf = (requestId: string, next: Next) =>
  `/device?request=${requestId}${next ? `&for=${next}` : ""}`;

/** The same question again, after a press that connected nothing because the machine changed. */
export const changedPathOf = (requestId: string, next: Next) =>
  `${pathOf(requestId, next)}&after=changed`;
