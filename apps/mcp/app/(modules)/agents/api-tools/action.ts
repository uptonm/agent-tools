"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadApi } from "../../../../access/api-catalog";
import { type Change, change, OFF } from "../../../../access/permissions";
import { requireOwner } from "../../../../auth/clerk";
import { offeredConnectors } from "../../../../calls/offered";
import { editPermissions } from "../../../../db/agents";
import { withdrawEmpty } from "../../../../suggestions/withdraw";

const setting = z.enum(["off", "ask", "allow"]);

export async function setApiPermission(form: FormData) {
  const user = await requireOwner();
  const id = z.uuid().parse(form.get("agent"));
  const service = form.get("service");
  const connector = (await offeredConnectors(user)).find(
    (each) => each.service === service,
  );
  const loaded = connector && (await loadApi(connector));
  const drawn = Number(form.get("upTo"));
  if (
    !loaded ||
    form.get("version") !== String(loaded.api.update) ||
    !Number.isSafeInteger(drawn) ||
    drawn < 1 ||
    drawn > loaded.api.update
  ) {
    throw new Error("The API tools changed. Open the page again.");
  }
  const name = form.get("tool");
  if (name) {
    const tool = loaded.byName.get(String(name));
    if (!tool?.fromApi) throw new Error("This API tool is gone.");
    const since = tool.fromApi.since;
    const chosen =
      form.get("setting") === "reset"
        ? undefined
        : setting.parse(form.get("setting"));
    if (chosen === "allow" && tool.fromApi.mostIs === "ask")
      throw new Error("This group has no Allow.");
    await withdrawEmpty(
      await editPermissions(user, id, (now) =>
        change(now, {
          tool: tool.name,
          since,
          setting: chosen,
        }),
      ),
    );
  } else {
    const groups = loaded.api.config.groups.map(({ name }) => name);
    const picked = z.array(z.enum(groups)).min(1).parse(form.getAll("group"));
    const column = z
      .enum(["reads", "writes"])
      .nullable()
      .parse(form.get("column"));
    const next = column ? setting.parse(form.get("setting")) : undefined;
    await withdrawEmpty(
      await editPermissions(user, id, (now) => {
        const changes = picked.flatMap((group): Change[] => {
          const declared = loaded.api.config.groups.find(
            ({ name }) => name === group,
          );
          if (next === "allow" && declared?.mostIs === "ask")
            throw new Error("This group has no Allow.");
          const before = now.groups?.get(group);
          if (column && next)
            return [
              {
                group,
                setting: {
                  ...(before ?? OFF),
                  upTo: before?.upTo ?? drawn,
                  [column]: next,
                },
              },
            ];
          return before && (before.reads !== "off" || before.writes !== "off")
            ? [
                {
                  group,
                  setting: { ...before, upTo: drawn },
                },
              ]
            : [];
        });
        return change(now, ...changes);
      }),
    );
  }
  revalidatePath("/", "layout");
}
