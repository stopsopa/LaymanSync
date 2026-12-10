import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// SC-13: Content-Security-Policy of the packaged app. Everything the app loads is local:
//   scripts  only its own files (no inline script, no eval, nothing from the network)
//   styles   own files + inline (the components use style attributes and <style> in shadow DOM)
//   images   own files + data: (icons embedded in the css)
// Only in the build: the dev server of Vite needs inline scripts and a websocket for hot reload.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'";

const contentSecurityPolicy = (): Plugin => ({
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml(html) {
    return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
  },
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  base: "./",
  server: {
    port: 5173,
  },
  build: {
    outDir: "dist",
    // every asset is a file: an inlined "data:" font would be refused by the Content-Security-Policy above
    assetsInlineLimit: 0,
  },
});
