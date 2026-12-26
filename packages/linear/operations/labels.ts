import { z } from "zod";
import type { LinearClient } from "../client";
import { readLabels } from "./find/label";
import { findTeam, findTeamIfGiven } from "./find/team";
import { save } from "./save";

/** A team's labels, with the ones that every team can use. */
export async function listLabels(
  client: LinearClient,
  teamRef: string | undefined,
) {
  const team = await findTeamIfGiven(client, teamRef);
  const { nodes, hasMore } = await readLabels(
    client,
    team && {
      or: [{ team: { id: { eq: team.id } } }, { team: { null: true } }],
    },
  );
  return {
    labels: nodes.map(({ parent, team, ...label }) => ({
      ...label,
      group: parent?.name ?? null,
      team: team?.key ?? null,
    })),
    hasMore,
  };
}

const CREATE_LABEL = `
  mutation CreateLabel($input: IssueLabelCreateInput!) {
    issueLabelCreate(input: $input) {
      success
      issueLabel { id name color }
    }
  }
`;

const createdSchema = z.object({
  issueLabel: z.object({ id: z.string(), name: z.string(), color: z.string() }),
});

interface NewLabel {
  name: string;
  team?: string;
  description?: string;
  color?: string;
  isGroup?: boolean;
  parentId?: string;
}

export async function createLabel(
  client: LinearClient,
  { team: teamRef, ...label }: NewLabel,
) {
  const team = teamRef === undefined ? null : await findTeam(client, teamRef);
  const { issueLabel } = await save(client, {
    document: CREATE_LABEL,
    field: "issueLabelCreate",
    variables: { input: { ...label, teamId: team?.id } },
    result: createdSchema,
    toDo: "create the label",
  });
  return { label: issueLabel, team: team?.key ?? null };
}
