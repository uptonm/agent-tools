import { Card, type CardProps } from "@agent-tools/design-kit";
import type { ReactNode } from "react";

/** The kit's card. Its title is a heading here, so that a screen reader can go from one to the next. */
export function TitledCard({
  title,
  ...card
}: Omit<CardProps, "title"> & { title: ReactNode }) {
  return <Card {...card} title={<h2>{title}</h2>} />;
}
