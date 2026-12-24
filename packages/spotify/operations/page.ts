export interface Page {
  market: string;
  limit: number;
  offset: number;
}

export const hasMore = ({ limit, offset }: Page, total: number) =>
  offset + limit < total;
