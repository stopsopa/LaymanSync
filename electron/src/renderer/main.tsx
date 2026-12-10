import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Roboto, bundled: the font of the Google Cloud console, without any request to the network
// Latin + Latin Extended (accented letters) in three weights. Other scripts use the font of the system.
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/roboto/latin-ext-400.css";
import "@fontsource/roboto/latin-ext-500.css";
import "@fontsource/roboto/latin-ext-700.css";
import "./index.css";
// gcp-css: the look of buttons, links, checkboxes, text and tooltips (see the comment at the top of the file)
import "./gcp-css.css";
// tooltips (popover-react-tooltip skill): placement, interestfor polyfill, popoverTarget on any element
import "./components/popover/popover.css";
import "interestfor";
import "./components/popover/popover.js";
// toasts (popover-react-toast skill): errors which have no place of their own in the window
import "./components/popover/toast.css";
import { ToasterContextProvider } from "./components/popover/ToasterContextProvider.tsx";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToasterContextProvider position="top-right" timeout={6000} theme="light" maxToasts={4}>
      <App />
    </ToasterContextProvider>
  </StrictMode>,
);
