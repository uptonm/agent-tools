import { Button } from "@agent-tools/design-kit";

/** The href comes from the validated session on an owner-visible run. */
export function TaskSessionLink({ href }: { href: string | null }) {
  return href ? (
    <Button href={href} variant="ghost" size="sm" iconEnd="external">
      Open T3 session
    </Button>
  ) : (
    <span className="ls-help">No session recorded</span>
  );
}
