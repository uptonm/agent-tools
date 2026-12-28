import { stripVTControlCharacters } from "node:util";

// Group by diagnostic and first application frame. Keep distinct assertion
// sites separate even when Bun prints the same expect() text for both.
export function failures(log: string) {
  const groups = new Map<string, string[]>();
  let cause = "";
  let frame = "";
  let file = "";
  function add(key: string, where: string) {
    const rows = groups.get(key) ?? [];
    rows.push(where);
    groups.set(key, rows);
  }
  for (const line of stripVTControlCharacters(log).split("\n")) {
    if (/\.test\.tsx?:$/.test(line)) {
      file = line.slice(0, -1).replace(/^::group::/, "");
      cause = frame = "";
    }
    const type = line.match(/^(.+?\(\d+,\d+\)): (error TS\d+: .+)/);
    if (type?.[2] && type[1]) add(type[2], type[1]);
    else if (/^\w*error: /i.test(line)) {
      cause = line;
      frame = "";
    } else if (cause && !frame && /^\s+at .*\.tsx?:\d+/.test(line))
      frame = line.trim();
    else if (line.startsWith("(fail) ")) {
      add(
        [cause || "Test failed", frame].filter(Boolean).join(" "),
        `${file} ${line.slice(7)}`,
      );
      cause = frame = "";
    }
  }
  return groups;
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("Missing log path");
  const groups = failures(await Bun.file(path).text());
  console.log("### Failures by diagnostic and source location");
  console.log("");
  if (!groups.size)
    console.log("No matching diagnostic. See the failed step log.");
  for (const [key, rows] of [...groups].slice(0, 30)) {
    for (const line of [
      `${rows.length} × ${key}`,
      ...rows.slice(0, 5).map((row) => `  ${row}`),
    ]) {
      console.log(`    ${line.slice(0, 400).replaceAll("\r", " ")}`);
    }
  }
}
