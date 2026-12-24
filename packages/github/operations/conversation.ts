import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf } from "../refs";
import { cut } from "../text";
import { AUTHOR, authorSchema } from "./author";

/** What people wrote on an issue or a pull request. The newest page comes first, and on it the oldest is on top. */

const MAX_BODY = 20_000;

const WRITTEN = `${AUTHOR} body url`;

const writtenSchema = z.object({
  author: authorSchema,
  body: z.string(),
  url: z.url(),
});

function cutBody<Written extends { body: string }>(written: Written) {
  const { text, isTruncated } = cut(written.body, MAX_BODY);
  return { ...written, body: text, bodyTruncated: isTruncated };
}

const PAGE = "totalCount pageInfo { hasPreviousPage startCursor }";

const pageOf = <Item extends z.ZodType>(item: Item) =>
  z.object({
    totalCount: z.int(),
    nodes: z.array(item),
    pageInfo: z.object({
      hasPreviousPage: z.boolean(),
      startCursor: z.string().nullable(),
    }),
  });

interface Page {
  limit: number;
  before?: string | undefined;
}

const variablesOf = ({ repo, number }: ItemRef, { limit, before }: Page) => ({
  ...repo,
  number,
  limit,
  before: before ?? null,
});

const placeOf = ({
  totalCount,
  pageInfo,
}: {
  totalCount: number;
  pageInfo: { hasPreviousPage: boolean; startCursor: string | null };
}) => ({
  total: totalCount,
  hasMore: pageInfo.hasPreviousPage,
  /** Asks for the ones before these. */
  before: pageInfo.hasPreviousPage ? pageInfo.startCursor : null,
});

const COMMENTS = `
  comments(last: $limit, before: $before) {
    nodes { ${WRITTEN} createdAt } ${PAGE}
  }
`;

const LIST_COMMENTS = `
  query ListComments(
    $owner: String!, $name: String!, $number: Int!, $limit: Int!, $before: String
  ) {
    repository(owner: $owner, name: $name) {
      issueOrPullRequest(number: $number) {
        ... on Issue { ${COMMENTS} }
        ... on PullRequest { ${COMMENTS} }
      }
    }
  }
`;

const commentSchema = writtenSchema.extend({ createdAt: z.string() });

const commentsSchema = z.object({
  repository: z.object({
    issueOrPullRequest: z.object({ comments: pageOf(commentSchema) }),
  }),
});

export async function listComments(
  client: GithubClient,
  ref: ItemRef,
  page: Page,
) {
  const { repository } = await client.query(
    LIST_COMMENTS,
    variablesOf(ref, page),
    `issue or pull request ${nameOf(ref.repo)}#${ref.number}`,
    commentsSchema,
  );
  const { comments } = repository.issueOrPullRequest;
  return { comments: comments.nodes.map(cutBody), ...placeOf(comments) };
}

const LIST_REVIEWS = `
  query ListPrReviews(
    $owner: String!, $name: String!, $number: Int!, $limit: Int!, $before: String
  ) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        reviews(last: $limit, before: $before) {
          nodes { ${WRITTEN} state submittedAt } ${PAGE}
        }
      }
    }
  }
`;

const reviewSchema = writtenSchema.extend({
  state: z.string(),
  submittedAt: z.string().nullable(),
});

const reviewsSchema = z.object({
  repository: z.object({
    pullRequest: z.object({ reviews: pageOf(reviewSchema) }),
  }),
});

export async function listReviews(
  client: GithubClient,
  ref: ItemRef,
  page: Page,
) {
  const { repository } = await client.query(
    LIST_REVIEWS,
    variablesOf(ref, page),
    `pull request ${nameOf(ref.repo)}#${ref.number}`,
    reviewsSchema,
  );
  const { reviews } = repository.pullRequest;
  return { reviews: reviews.nodes.map(cutBody), ...placeOf(reviews) };
}

const MAX_REPLIES = 50;

const LIST_THREADS = `
  query ListPrThreads(
    $owner: String!, $name: String!, $number: Int!, $after: String
  ) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        reviewThreads(first: 50, after: $after) {
          nodes {
            isResolved isOutdated path line originalLine
            comments(first: ${MAX_REPLIES}) { totalCount nodes { ${WRITTEN} createdAt } }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

const threadSchema = z.object({
  isResolved: z.boolean(),
  /** The lines it's about have changed since. */
  isOutdated: z.boolean(),
  path: z.string(),
  /** Null when it's outdated, or about the whole file. */
  line: z.int().nullable(),
  originalLine: z.int().nullable(),
  comments: z.object({ totalCount: z.int(), nodes: z.array(commentSchema) }),
});

const threadsSchema = z.object({
  repository: z.object({
    pullRequest: z.object({
      reviewThreads: z.object({
        nodes: z.array(threadSchema),
        pageInfo: z.object({
          hasNextPage: z.boolean(),
          endCursor: z.string().nullable(),
        }),
      }),
    }),
  }),
});

/** GitHub can't leave out the resolved ones, so they are sorted out here. */
export async function listThreads(
  client: GithubClient,
  ref: ItemRef,
  { unresolvedOnly, limit }: { unresolvedOnly: boolean; limit: number },
) {
  const getPage = async (after: string | null) => {
    const { repository } = await client.query(
      LIST_THREADS,
      { ...ref.repo, number: ref.number, after },
      `pull request ${nameOf(ref.repo)}#${ref.number}`,
      threadsSchema,
    );
    return repository.pullRequest.reviewThreads;
  };
  const threads: z.output<typeof threadSchema>[] = [];
  let after: string | null = null;
  do {
    const { nodes, pageInfo }: Awaited<ReturnType<typeof getPage>> =
      await getPage(after);
    threads.push(
      ...nodes.filter((each) => !unresolvedOnly || !each.isResolved),
    );
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after && threads.length <= limit);
  return {
    threads: threads
      .slice(0, limit)
      .map(({ comments, line, originalLine, ...thread }) => ({
        ...thread,
        line: line ?? originalLine,
        comments: comments.nodes.map(cutBody),
        commentsTruncated: comments.totalCount > comments.nodes.length,
      })),
    hasMore: threads.length > limit,
  };
}
