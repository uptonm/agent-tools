import { createRoot } from "../../../../../apps/mcp/node_modules/react-dom/client.js";
import { Sketch } from "./sketch";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Sketch />);
