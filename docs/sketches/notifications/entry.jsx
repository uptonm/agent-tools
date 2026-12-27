import { SECTIONS, TABS } from "../../../apps/mcp/frame/modules";
import { createElement } from "../../../apps/mcp/node_modules/react";
import { createRoot } from "../../../apps/mcp/node_modules/react-dom/client";
import { Notifications } from "../../../packages/design-kit/docs/sketches/notifications/sketch";

createRoot(document.getElementById("root")).render(
  createElement(Notifications, { sections: SECTIONS, tabs: TABS }),
);
