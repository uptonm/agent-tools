/** Keeps what people outside may have written apart from the rest of an answer. The hosted app marks all of it. */
export const untrusted = <Content>(content: Content): { content: Content } => ({
  content,
});
