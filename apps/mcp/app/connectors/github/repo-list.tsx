import Link from "next/link";

interface Props {
  repos: string[];
  page: number;
  pageCount: number;
}

const pathOf = (page: number) => `/connectors?repos=${page}`;

export function RepoList({ repos, page, pageCount }: Props) {
  return (
    <>
      <ul>
        {repos.map((repo) => (
          <li key={repo}>{repo}</li>
        ))}
      </ul>
      {pageCount > 1 && (
        <p>
          {page > 1 && <Link href={pathOf(page - 1)}>Previous</Link>} Page{" "}
          {page} of {pageCount}{" "}
          {page < pageCount && <Link href={pathOf(page + 1)}>Next</Link>}
        </p>
      )}
    </>
  );
}
