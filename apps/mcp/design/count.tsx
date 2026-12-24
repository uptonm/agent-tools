import styles from "./count.module.css";

/** A small number next to a word. `what` says to screen readers what is counted. */
export function Count({ value, what }: { value: number; what: string }) {
  if (value === 0) return null;
  return (
    <span className={styles.count}>
      {value > 99 ? "99+" : value}
      <span className="visually-hidden"> {what}</span>
    </span>
  );
}
