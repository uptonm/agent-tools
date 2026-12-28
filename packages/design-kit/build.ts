import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

const EXPORT = join(import.meta.dir, "export");
const BUILT = join(import.meta.dir, "built");
const FONTS = [
  "fonts/InterVariable-latin.woff2",
  "fonts/JetBrainsMono-latin.woff2",
];

const readExport = (path: string) => Bun.file(join(EXPORT, path));

function changed(what: string): Error {
  return new Error(
    `The export is built differently than before: ${what}. build.ts has to learn the new form.`,
  );
}

/**
 * The bundle is one function that takes React from the page and puts every component on
 * window.LS. This makes it a module that imports React and exports the components.
 */
function toModule(bundle: string): string {
  const [, body, groups] =
    bundle.match(
      /^(?:\/\*.*?\*\/\s*)?\(\(\)=>\{(.*)window\.LS=Object\.assign\(window\.LS\|\|\{\},([\w$,]+)\);\}\)\(\);\s*$/s,
    ) ?? [];
  if (!body || !groups) throw changed("the bundle has another start or end");

  const exported: string[] = [];
  let code = body;
  for (const group of groups.split(",")) {
    // Such as: var Le={};J(Le,{Icon:()=>f,StatusIcon:()=>za});
    const name = group.replaceAll("$", "\\$");
    const list = new RegExp(
      `var ${name}=\\{\\};[\\w$]+\\(${name},\\{((?:[\\w$]+:\\(\\)=>[\\w$]+,?)+)\\}\\);`,
    );
    const members = code.match(list)?.[1];
    if (!members) throw changed(`the bundle doesn't list what is in ${group}`);
    code = code.replace(list, "");
    for (const member of members.split(",")) {
      const [as, local] = member.split(":()=>");
      exported.push(`${local} as ${as}`);
    }
  }
  if (/\bwindow\b|\bReactDOM\b/.test(code)) {
    throw changed("the bundle needs a browser before anything is on the page");
  }
  return [
    '"use client";',
    "// Written by build.ts. The icons are from Lucide: see licenses/Lucide.txt.",
    'import * as React from "react";',
    code.trim(),
    `export{${exported.join(",")}};`,
    "",
  ].join("\n");
}

/** The types without what they say about window.LS, which isn't there. */
function toTypes(types: string): string {
  const kept = types.replace(/^declare global \{.*\}\n?/m, "");
  if (/\bWindow\b/.test(kept)) throw changed("the types add to Window");
  return kept;
}

const withoutComments = (css: string) =>
  css.replace(/\/\*.*?\*\//gs, "").replace(/^\s*\n/gm, "");

/** Keep explicit themes for previews and let an app opt into the system theme. */
function withSystemTheme(tokens: string): string {
  const dark = tokens.match(/:root, \[data-theme="dark"\] (\{[^}]+\})/)?.[1];
  const light = tokens.match(/\[data-theme="light"\] (\{[^}]+\})/)?.[1];
  if (!dark || !light) throw changed("the dark or light theme is missing");
  return `${tokens}
@media (prefers-color-scheme: light) {
  :root[data-theme="system"] ${light}
}
@media (display-mode: standalone) {
  @supports (-webkit-touch-callout: none) {
    /* iOS puts white status icons over the installed app. */
    :is([data-status-bar="page"], [data-status-bar="auth"] .ls-authpage header) ${withoutComments(dark).replace(/[ \t]+$/gm, "")}
  }
}`;
}

/** Every file of built/, by its path there. */
export async function build(): Promise<Map<string, string | Uint8Array>> {
  const [bundle, types, tokens, styles] = await Promise.all([
    readExport("components/bundle.js").text(),
    readExport("components/index.d.ts").text(),
    readExport("tokens.css").text(),
    readExport("components/bundle.css").text(),
  ]);
  const files = new Map<string, string | Uint8Array>([
    ["kit.js", toModule(bundle)],
    ["kit.d.ts", toTypes(types)],
    ["kit.css", withoutComments(`${withSystemTheme(tokens)}\n${styles}`)],
  ]);
  for (const font of FONTS) files.set(font, await readExport(font).bytes());
  return files;
}

if (import.meta.main) {
  const files = await build();
  await rm(BUILT, { recursive: true, force: true });
  for (const [path, content] of files) {
    await mkdir(dirname(join(BUILT, path)), { recursive: true });
    await Bun.write(join(BUILT, path), content);
  }
  console.log(`Wrote ${files.size} files to ${BUILT}`);
}
