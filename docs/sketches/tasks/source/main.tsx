import { createRoot } from "react-dom/client";
import { DirectionA } from "./direction-a";
import { DirectionB, type Scene } from "./direction-b";
import { DirectionC } from "./direction-c";
import { Phone } from "./phone";
import { Start } from "./start";

/** Which sketch an address shows: /b is direction B, /b/task one of its moments. */
function Page() {
  const [, direction, scene = "live"] = location.pathname.split("/");
  if (direction === "b") return <DirectionB scene={scene as Scene} />;
  if (direction === "a") return <DirectionA />;
  if (direction === "c") return <DirectionC />;
  if (direction === "phone") return <Phone scene={scene} />;
  return <Start />;
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Page />);
