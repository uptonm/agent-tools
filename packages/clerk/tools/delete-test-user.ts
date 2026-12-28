import { definePlannedTool } from "@agent-tools/internal";
import { z } from "zod";
import { userId } from "../calls";
import { connect } from "../connect";
import { planDelete } from "../operations/delete-test-user";
export const deleteTestUserTool = definePlannedTool(
  {
    name: "clerk_delete_test_user",
    description:
      "Permanently delete a Development test user by ID. Preview first. Make test users on the site with jane+clerk_test@example.com and code 424242.",
    effect: "destructive",
    careful: "Deletes",
    input: z.strictObject({ id: userId }),
    action: ({ id }) => `permanently delete Clerk Development user ${id}`,
    plan: ({ id }, context) => planDelete(context, id),
  },
  connect,
);
