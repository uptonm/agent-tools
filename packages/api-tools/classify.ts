import type { ToolEffect } from "@agent-tools/internal";
import type { ApiRoute } from "@agent-tools/internal/api";
import type { Operation } from "./read/openapi";
import { wordsOf } from "./secret-names";

const set = (words: string) => new Set(words.split(" "));
const changes = set(
  "create add delete remove update set revoke rotate regenerate reset start stop restart trigger run execute send generate accept approve cancel activate deactivate enable disable purge sync refresh renew logout unsubscribe redeliver retry rerun dismiss move transfer import publish deploy confirm join leave claim issue mint sign roll merge promote disarm close open connect disconnect request acquire release clear archive restore reboot upload reload apply rollback lock unlock block unblock subscribe register install uninstall",
);
export const reads = set(
  "list get search query find lookup check validate preview render count compare diff simulate trace fetch retrieve read describe show view download export calculate estimate evaluate inspect analyze detect",
);
const destructive = set(
  "reset revoke cancel delete remove replace purge disable stop",
);
export const keys = set(
  "token tokens key keys secret secrets credential credentials password passwords psk passphrase",
);
const money = set(
  "billing bill payment payments purchase subscription subscriptions invoice invoices charge order orders buy checkout credits registrar pricing",
);
const access = set(
  "member members membership memberships collaborator collaborators permission permissions role roles access token tokens key keys sso saml oauth auth login session sessions password mfa invitation invitations",
);
const protection = set(
  "firewall firewalls ruleset rulesets protection policies",
);
const sends = set("email emails sms webhook webhooks");
const goesLive = set(
  "deploy deployment deployments publish promote release releases production dns domain domains redirect redirects dispatches",
);
const goingLive = set("merge rerun start trigger promote roll unpause");
const stopping = set("cancel stop pause disable restart purge disarm");

export const staticParts = (path: string) =>
  path.split("/").flatMap((part) => {
    if (!part) return [];
    const named = /^\{[a-zA-Z0-9_.-]+\}(?::([A-Za-z0-9._-]+))?$/.exec(part);
    if (named) return named[1] ? [named[1]] : [];
    const colon = part.indexOf(":");
    return colon > 0
      ? [part.slice(0, colon), part.slice(colon + 1)].filter(Boolean)
      : [part];
  });

export const routeKey = ({ method, path }: ApiRoute) => `${method} ${path}`;

/** `{id}` and `{user_id}` in the same place are the same route. */
export const routeShape = ({ method, path }: ApiRoute) =>
  `${method} ${path
    .split("/")
    .map((part) =>
      /^\{[a-zA-Z0-9_.-]+\}(?::[A-Za-z0-9._-]+)?$/.test(part)
        ? part.replace(/^\{[a-zA-Z0-9_.-]+\}/, "{}").toLowerCase()
        : part.toLowerCase(),
    )
    .join("/")}`;

export const namesKey = (title: string, path: string) =>
  wordsOf([title, ...staticParts(path).slice(-2)].join(" ")).some((word) =>
    keys.has(word),
  );

export const safeRead = ({ method }: ApiRoute) =>
  method === "GET" || method === "HEAD";

/** A POST whose path or title says query or GraphQL may run free text. */
const openPost = set("query graphql");

export const postRead = (
  { method, path }: ApiRoute,
  title: string,
): boolean => {
  const verb = staticParts(path).at(-1)?.toLowerCase() ?? "";
  const first = wordsOf(title)[0] ?? "";
  return (
    method === "POST" &&
    reads.has(first) &&
    reads.has(verb) &&
    !changes.has(verb) &&
    !openPost.has(first) &&
    !openPost.has(verb)
  );
};

const runsText = set(
  "sql query command commands program programs graphql statement statements script scripts",
);

/** True when an input can carry a command, SQL, a program or GraphQL text. */
export const runsFreeText = (
  inputs: readonly { readonly name: string; readonly wireName?: string }[],
) =>
  inputs.some(({ name, wireName }) =>
    [name, wireName ?? name].some((each) =>
      wordsOf(each).some((word) => runsText.has(word)),
    ),
  );

const namedVerbs = set(
  "create add delete remove update get list set send search fetch",
);

/** A name such as `issueBatchCreate` is "Create issue batch". */
function fromName(id: string): string {
  const words = wordsOf(id);
  const last = words.at(-1);
  const ordered =
    last && namedVerbs.has(last) && !namedVerbs.has(words[0] ?? "")
      ? [last, ...words.slice(0, -1)]
      : words;
  return ordered.join(" ");
}

function titleOf({ summary, id }: Operation): string {
  const firstLine = summary.trim().split(".")[0]?.trim() || fromName(id);
  const sentence = firstLine.replace(
    /^(gets|sends|lists|shows|creates|updates|deletes|returns)\b/i,
    (verb) => (verb.toLowerCase() === "returns" ? "Get" : verb.slice(0, -1)),
  );
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

const withoutLabel = (title: string) => {
  let text = title.trim();
  for (;;) {
    const next = text
      .replace(/^\[[^\]]+\]\s*/, "")
      .replace(/^[A-Za-z][\w]*:\s*/, "")
      .replace(/^[A-Za-z][\w]*\s+-\s+/, "");
    if (next === text) return text;
    text = next;
  }
};

const stem = (word: string) =>
  word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

export const knownWord = (words: ReadonlySet<string>, word: string) =>
  words.has(word) || words.has(stem(word));

export const firstWord = (title: string) =>
  wordsOf(withoutLabel(title))[0] ?? "";

export function classify(
  op: Operation,
  groupWords: string | undefined,
  namedRead = false,
  namedWrite = false,
) {
  const title = titleOf(op);
  const verb = firstWord(title);
  const looks = safeRead(op);
  const mayChange = looks && (knownWord(changes, verb) || namedWrite);
  const free = op.method === "POST" && runsFreeText(op.inputs);
  const read =
    (looks && !mayChange) ||
    (!free && postRead(op, title)) ||
    (namedRead && op.method === "POST" && !free);
  const effect: ToolEffect = read
    ? "read"
    : ["DELETE", "PUT", "PATCH"].includes(op.method) || destructive.has(verb)
      ? "destructive"
      : "write";
  const includes = (words: ReadonlySet<string>) =>
    wordsOf([title, ...staticParts(op.path).slice(-2)].join(" ")).some((word) =>
      words.has(word),
    );
  const careful: string | false = read
    ? false
    : mayChange
      ? "May change something"
      : op.method !== "GET" && op.hasSecret && includes(keys)
        ? "Makes a key"
        : includes(money)
          ? "Can cost money"
          : includes(access)
            ? "Changes who gets in"
            : includes(protection)
              ? "Changes protection"
              : op.method === "DELETE"
                ? "Deletes"
                : verb === "send" || includes(sends)
                  ? "Sends to other people"
                  : goingLive.has(verb) || includes(goesLive)
                    ? "May go live"
                    : stopping.has(verb)
                      ? "Stops or turns off"
                      : (groupWords ?? "Not checked by hand");
  return { title, effect, careful };
}
