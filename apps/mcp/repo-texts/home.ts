import { connect, findSaved, github } from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import {
  branchFor,
  type FilePlace,
  listClosed,
  proofOf,
  type Shelf,
} from "../db/repo-texts";
import { findSpecPull } from "../db/spec-pulls";
import { NotAgain } from "../decisions/kind";
import { note } from "../server/note";
import type { Home } from "../suggestions/home";
import { noteApproved } from "./approve";
import { readPlace } from "./place";
import { proposalState, readyProposal } from "./proposal-github";
import { ProposalChanged } from "./proposal-github-client";
import { catchUp, openFile, openRepo, saveInRepo } from "./save";
import { commitTitle } from "./title";

/** GitHub's clock and the database's may differ. */
const CLOCKS_MS = 10 * 60_000;
/** Longer than a look at one repo takes. */
const PATIENCE_MS = 15_000;

/** What one is saved for. Its branch goes by that. */
const reasonFor = (id: string) => `suggestion ${id}`;

/** A missing link must never let a draft reach the direct-save path. */
async function linkedPull(
  shelf: Shelf,
  at: FilePlace,
  id: string,
  { agentId, request }: { agentId: string; request: string },
) {
  const pull = await findSpecPull(shelf.userId, id);
  if (
    !pull ||
    pull.agentId !== agentId ||
    pull.requestId !== request ||
    pull.repoId !== at.repoId ||
    pull.path !== at.path
  ) {
    throw new ToolError(
      "not_allowed",
      "This proposal's pull request could not be verified.",
    );
  }
  return pull;
}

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
      const heading = copy?.blob ? copy.approvedHeading : null;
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

    async isClosed(userId, place) {
      const { shelf, at } = open(userId, place);
      return (await listClosed(shelf)).has(at.repoId);
    },

    async find(userId, place, { id, since, change, version: upTo, pull }) {
      const { shelf, at } = open(userId, place);
      if (pull)
        return proposalState(
          shelf,
          await linkedPull(shelf, at, id, pull),
          change.isIn,
        );
      const { name } = await openRepo(shelf, at.repoId);
      const { client } = await connect(toolContext(userId, github), "look");
      const found = await findSaved(client, name, {
        ...{ path: at.path, upTo, isIn: change.isIn },
        branch: branchFor(shelf, at, reasonFor(id)),
        line: proofLine(shelf, at, id),
        since: new Date(since.getTime() - CLOCKS_MS),
      });
      if (found.state === "saved" && upTo === undefined) {
        // The copy may not have it yet, and would get a mark until it does.
        await note("a look at a repo", () => refresh(userId, at.repoId), {
          patienceMs: PATIENCE_MS,
        });
      }
      return found;
    },

    async noteApproved(userId, place, change) {
      const { shelf, at } = open(userId, place);
      await noteApproved(shelf, at, change);
    },

    async save(userId, place, { id, text, version, change, isProposed, pull }) {
      const { shelf, at } = open(userId, place);
      const { commit, copy } = await openFile(shelf, at);
      // A look was faster, so there's something newer to read already.
      if (commit !== version) return false;
      if (pull) {
        const draft = await linkedPull(shelf, at, id, pull);
        if (draft.baseSha !== version) {
          throw new NotAgain(
            "The base of this draft changed. Review a fresh proposal.",
            "ours",
          );
        }
        try {
          await readyProposal(shelf, draft, text);
        } catch (error) {
          // A changed PR needs a new proposal. Leave network errors retryable.
          if (error instanceof ProposalChanged)
            throw new NotAgain(error.message, "ours");
          throw error;
        }
        return { link: draft.url };
      }
      const isSaved = await saveInRepo(shelf, at, {
        ...{ onto: version, text, change, isProposed, isNew: !copy?.blob },
        title: copy?.blob
          ? commitTitle("Change", copy.approvedHeading, noun)
          : `Add a ${noun}`,
        lines: [`Suggestion: ${id}`, proofLine(shelf, at, id)],
        reason: reasonFor(id),
      });
      if (isSaved === false) {
        await catchUp(shelf, at.repoId, version, () =>
          refresh(userId, at.repoId),
        );
      }
      return isSaved;
    },
  };
}
