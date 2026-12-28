import { createRoot } from "react-dom/client";
import { Sketch } from "./sketch";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Sketch />);
