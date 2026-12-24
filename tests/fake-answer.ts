/**
 * Every service gives the same answer: the one in FAKE_ANSWER, as JSON. For
 * what may come from something in front of a service, such as a firewall.
 */
const answer = JSON.parse(process.env.FAKE_ANSWER ?? "{}");

globalThis.fetch = Object.assign(
  async () => new Response(answer.body, answer),
  {
    preconnect: fetch.preconnect,
  },
);
