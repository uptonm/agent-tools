import { Card, type CardProps } from "@agent-tools/design-kit";

/** The kit's card. Its title is a heading here, so that a screen reader can go from one to the next. */
export function TitledCard({ title, ...card }: CardProps & { title: string }) {
  return <Card {...card} title={<h2>{title}</h2>} />;
}
