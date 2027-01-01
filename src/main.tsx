import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadAppData } from "./services/appStore";
import { runDiagnostics } from "./services/diagnostics";
import { getStore } from "./services/storage";
import "./styles/tokens.css";
import "./styles/shell.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Safari Arcade could not start: index.html is missing the #root element.");
}

// The save test used by Settings and by the Mac app's automated self-test.
void runDiagnostics();
// Saved players, scores and settings. The app waits for these before drawing.
void loadAppData(getStore());

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
