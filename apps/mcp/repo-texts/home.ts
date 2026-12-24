import { connect, github, hasCommitWith } from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import { type FilePlace, proofOf, type Shelf } from "../db/repo-texts";
import type { Home } from "../suggestions/home";
import { readPlace } from "./place";
import { openFile, openRepo, saveInRepo } from "./save";
import { approvedHeading, commitTitle } from "./title";

/** GitHub's clock and the database's may differ. */
const CLOCKS_MS = 10 * 60_000;

interface Texts {
  readonly kind: string;
  readonly noun: string;
  readonly folder: string;
  /** Brings the copy of one repo up to date. */
  refresh(userId: string, repoId: number): Promise<void>;
}

/** The files in one folder of every repo, for `suggestions`: read from the copy, and saved with a commit. */
export function repoHome({ kind, noun, folder, refresh }: Texts): Home {
  function open(
    userId: string,
    place: string,
  ): { shelf: Shelf; at: FilePlace } {
    const at = readPlace(place, folder);
    if (!at) {
      throw new ToolError(
        "invalid_input",
        `No ${noun} can be there. It has to be a .md file in ${folder}.`,
      );
    }
    return { shelf: { userId, folder }, at };
  }

  /** A line that only the commit with this suggestion has in it. */
  const proofLine = (shelf: Shelf, at: FilePlace, id: string) =>
    `Approval: ${proofOf(shelf, at, id)}`;

  return {
    kind,
    noun,

    /** Only the heading that the owner approved is theirs. Whoever moves or adds a file picks its path. */
    async nameOf(userId, place) {
      const { shelf, at } = open(userId, place);
      const { repo, copy } = await openFile(shelf, at);
      const heading = copy?.blob ? approvedHeading(copy) : null;
      return {
        name: heading ?? at.path,
        isApproved: heading !== null,
        within: repo.name,
      };
    },

    /** The version is the commit that the copy is from. It's another one after each push, whichever file that's about. */
    async read(userId, place) {
      const { shelf, at } = open(userId, place);
      const { commit, copy } = await openFile(shelf, at);
      if (copy?.blob && copy.text === undefined) {
        throw new ToolError(
          "invalid_input",
          `This ${noun} can't be shown here, so nobody can suggest a change to it.`,
        );
      }
      return { text: copy?.text, version: commit };
    },

    async isSaved(userId, place, { id, since, version: upTo }) {
      const { shelf, at } = open(userId, place);
      const { name } = await openRepo(shelf, at.repoId);
      const { client } = await connect(toolContext(userId, github), "look");
      return hasCommitWith(client, name, {
        ...{ path: at.path, line: proofLine(shelf, at, id), upTo },
        since: new Date(since.getTime() - CLOCKS_MS),
      });
    },

    async save(userId, place, { id, text, version }) {
      const { shelf, at } = open(userId, place);
      const { commit, copy } = await openFile(shelf, at);
      // A look was faster, so there's something newer to read already.
      if (commit !== version) return false;
      const isSaved = await saveInRepo(shelf, at, {
        ...{ onto: version, from: copy?.blob ?? null, text },
        title: copy?.blob
          ? commitTitle("Change", approvedHeading(copy), noun)
          : `Add a ${noun}`,
        lines: [`Suggestion: ${id}`, proofLine(shelf, at, id)],
        branch: `agent-tools/${id}`,
      });
      if (isSaved === false) await refresh(userId, at.repoId);
      return isSaved;
    },
  };
}
