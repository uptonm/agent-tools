import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Machines } from "./machines";

createRoot(document.getElementById("root")).render(
  createElement(Machines, {
    mark: document.getElementById("root").dataset.mark,
  }),
);
