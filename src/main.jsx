import React from "react";
import { createRoot } from "react-dom/client";
// The shared styles first, so a page's own come after them.
import "./ui/fonts.js";
import "./ui/tokens.css";
import "./ui/ui.css";
import App from "./app/App";
import { guestStore } from "./app/guestStore";
import JournalRoot from "./JournalRoot";
import "./styles.css";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready)
    .then(registration => registration.active?.postMessage("warm-guide-photos")).catch(() => {});
}

createRoot(document.getElementById("root")).render(<JournalRoot App={App} guestStore={guestStore}/>);
