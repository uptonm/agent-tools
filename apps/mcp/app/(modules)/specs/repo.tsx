"use client";

import { Select } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";

/** Only the specs of one repo, with what's being searched for. */
export function ChooseRepo({
  repos,
  chosen,
  words,
}: {
  repos: readonly { id: string; name: string }[];
  /** Empty for all of them. */
  chosen: string;
  words: string;
}) {
  const router = useRouter();
  const options = [
    { value: "", label: "All repos" },
    ...repos.map(({ id, name }) => ({ value: id, label: name })),
  ];
  function open(repo: string) {
    const query = new URLSearchParams({
      ...(words && { q: words }),
      ...(repo && { repo }),
    });
    router.push(`/specs${query.size > 0 ? `?${query}` : ""}`);
  }
  return (
    <div className={styles.repo}>
      <Select
        aria-label="Repo"
        options={options}
        value={chosen}
        onChange={open}
      />
    </div>
  );
}
