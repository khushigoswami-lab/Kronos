import React from "react";
import { createRoot } from "react-dom/client";
import { GenerateDeckPanel } from "../../../src/components/ppt/GenerateDeckPanel";
import "./panel.css";

const isDark = new URLSearchParams(window.location.search).get("theme") === "dark";
document.documentElement.classList.toggle("dark", isDark);

createRoot(document.getElementById("root")!).render(
  <main
    data-testid="generate-deck-panel-fixture"
    className="mx-auto w-full"
    style={{ width: "896px", maxWidth: "100%", padding: "0" }}
  >
    <GenerateDeckPanel meetingDate="2026-10-14" />
  </main>,
);
