// Entry of the end to end tests. Do not run it directly: /bin/bash electron/e2e/e2e.sh  (xx e2e)
//
// It has to live in this directory: Electron takes the directory of the file it is started with
// as the "app path", and src/main/main.ts loads dist/index.html relative to it.
import "./e2e/harness.mjs"; // temporary userData, stubs of native dialogs, the scenarios

await import("./dist-electron/main/main.js"); // the real application, not modified
