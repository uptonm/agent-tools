import { MORE, SECTIONS, TABS } from "../../../apps/mcp/frame/modules";
import { createElement } from "../../../apps/mcp/node_modules/react";
import { createRoot } from "../../../apps/mcp/node_modules/react-dom/client";
import { Changes } from "../../../apps/mcp/texts/changes";
import { compare } from "../../../apps/mcp/texts/compare";
import { Markdown } from "../../../apps/mcp/texts/markdown";
import { Sketch } from "../../../packages/design-kit/docs/sketches/specs/sketch";

function renderDiff(before, after) {
  const difference = compare(before, after);
  return {
    content: createElement(Changes, { difference }),
    missing: difference.missing,
  };
}

createRoot(document.getElementById("root")).render(
  createElement(Sketch, {
    Markdown,
    renderDiff,
    sections: SECTIONS,
    tabs: TABS,
    more: MORE,
  }),
);
