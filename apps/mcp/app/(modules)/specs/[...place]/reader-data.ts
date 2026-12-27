import { connect, github, listFileChanges } from "@agent-tools/github";
import { toolContext } from "../../../../calls/tool-context";
import type { Listed, Opened } from "../../../../repo-texts/read";
import { note } from "../../../../server/note";
import { destinationOf, type LinkTo } from "../../../../texts/addresses";
import { type Part, paragraphsOf, wordsOf } from "../../../../texts/paragraphs";
import { sectionsOf } from "../../../../texts/sections";
import { linksIn } from "../address";
import { groupsOf } from "../index-data";
import { acceptedPath } from "../spec-links";

const HISTORY_SIZE = 10;

export async function historyOf(userId: string, { repo, path }: Opened) {
  if (!repo.commit || repo.goneSince) return [];
  const { commit } = repo;
  let history: Awaited<ReturnType<typeof listFileChanges>> | undefined;
  await note("loading spec history", async () => {
    const { client } = await connect(toolContext(userId, github), {
      permissions: { contents: "read" },
      only: repo.repoId,
    });
    history = await listFileChanges(
      client,
      repo.name,
      path,
      commit,
      HISTORY_SIZE,
    );
  });
  return history;
}

function* partsOf(part: Part): Generator<Part> {
  yield part;
  for (const child of part.parts) yield* partsOf(child);
}

export function readerData(
  spec: Opened,
  all: readonly Listed[],
  title: string,
  accepted = false,
) {
  const others = all.filter(
    (other) =>
      other.repoId === spec.repoId &&
      (accepted ? other.approvedBlob : other.blob) !== null &&
      !other.repo.goneSince,
  );
  const area = groupsOf(others).find(({ files }) =>
    files.some(({ place }) => place === spec.place),
  );
  const linkTo = linksIn(
    spec,
    all,
    accepted
      ? (file) => acceptedPath(`${file.repoId}/${file.path}`)
      : undefined,
  );
  const text = spec.text ?? spec.approved ?? "";
  const paragraphs = paragraphsOf(text);
  const sections = sectionsOf(text, paragraphs).filter(
    ({ level }) => level > 0,
  );
  const [first, second] = paragraphs;
  const hasTitle = first?.part?.token.tag === "h1";
  // Keep an unapproved title in the text if it differs from the reader's own title.
  const ownTitle = hasTitle && first.part && wordsOf(first.part) === title;
  const intro = hasTitle ? second : first;
  const last =
    ownTitle && intro?.part?.token.type === "paragraph_open"
      ? intro
      : ownTitle
        ? first
        : undefined;
  const headings = hasTitle ? sections.slice(1) : sections;
  const parts = paragraphs.flatMap(({ part }) =>
    part ? [...partsOf(part)] : [],
  );
  const related = relatedSpecs(spec, others, area?.files ?? [], parts, linkTo);
  return {
    area,
    bodyStart: last?.end ?? 0,
    hasCode: parts.some(
      ({ token }) => token.type === "fence" || token.type === "code_block",
    ),
    headings,
    linkTo,
    related,
  };
}

function relatedSpecs(
  spec: Opened,
  others: readonly Listed[],
  group: readonly Listed[],
  parts: readonly Part[],
  linkTo: LinkTo,
) {
  const linked = new Set<string>();
  for (const token of parts.flatMap(({ token }) => token.children ?? [token])) {
    if (token.type !== "link_open") continue;
    const link = destinationOf(token, undefined, {
      linkTo,
      names: new Set(),
    }).href;
    if (link?.startsWith("/specs/")) linked.add(link.split("#")[0] ?? "");
  }
  const byAddress = new Map(
    others.map((file) => [linkTo(`/${file.path}`), file]),
  );
  const references = [...linked].flatMap(
    (address) => byAddress.get(address) ?? [],
  );
  // Product areas are meaningful. For other repos, use the links in the spec.
  const nearby = spec.repo.name === "uptonm/agent-tools" ? group : [];
  return [...new Set([...references, ...nearby])]
    .filter(({ place }) => place !== spec.place)
    .slice(0, 5);
}
