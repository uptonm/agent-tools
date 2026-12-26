import { installedRepos } from "./fake-github-data";

interface Database {
  query(sql: string, values: unknown[]): Promise<unknown>;
}

/** As it comes from the fake GitHub, or as one of its repos that keep their files. */
interface OneRepo {
  readonly id: number;
  readonly name: string | undefined;
  readonly full_name?: string;
}

/** What the owner does on GitHub's page on Connectors. GitHub has to be connected. */
export async function switchReposOn(
  database: Database,
  userId: string,
  ...repos: readonly OneRepo[]
): Promise<void> {
  for (const { id, name, full_name = name } of repos) {
    await database.query(
      "insert into connection_picks (user_id, service, item_id, name) values ($1, 'github', $2, $3) on conflict do nothing",
      [userId, String(id), full_name],
    );
  }
}

/** All that the App can see, unless a test gave the fake others. */
export const switchAllOn = (database: Database, userId: string) =>
  switchReposOn(database, userId, ...installedRepos);

/** All of them, as the tools get them. */
export const ALL_ON = installedRepos.map(({ id }) => id).join(",");
