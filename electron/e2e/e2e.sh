# End to end tests of the application: starts the real app (main + preload + built renderer),
# clicks through it and checks the window and the disk. Scenarios: e2e/harness.mjs (description at its top).
#
#   /bin/bash electron/e2e/e2e.sh              build, then run          (xx e2e)
#   /bin/bash electron/e2e/e2e.sh --no-build   run what is already built (xx e2e --no-build)
#
# A window of the application appears for the time of the run (about half a minute), do not click in it.
# Your own config and folders are not touched: everything happens in new temporary directories.
#
# Needs: node modules, electron binary and rclone binary - all three: xx install
# Result: exit code 0 = all passed. Report and screenshots of failed scenarios: electron/e2e/out/
#
# env:
#   E2E_BIG_FILES   number of files of the "long" copy (default 40000). Raise it when the scenario
#                   "stop" says the copy finished before Stop was pressed (very fast disk)
#   E2E_TIMEOUT_MS  limit of the whole run (default 240000)
#
# macOS only for now: bin of rclone is downloaded for darwin and win32 (download-bins.sh),
# and the check of running rclone processes uses pgrep.

_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd -P )"
ELECTRON_DIR="$(dirname "${_DIR}")"
OUT="${_DIR}/out"

cd "${ELECTRON_DIR}" || exit 1

if [ ! -f "node_modules/electron/path.txt" ] || [ ! -d "bin" ]; then
  echo "${0} error: dependencies are missing (node modules, electron binary or rclone in electron/bin), run first: xx install"
  exit 1
fi

# debugger / loader flags of the shell must not reach electron and npm
export NODE_OPTIONS=""

if [ "${1}" != "--no-build" ]; then
  echo "${0}: building (skip with --no-build)"
  npm run build || {
    echo "${0} error: build failed"
    exit 1
  }
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-electron/main/main.js" ]; then
  echo "${0} error: the app is not built (dist/index.html, dist-electron/main/main.js), run without --no-build"
  exit 1
fi

rm -rf "${OUT}"
mkdir -p "${OUT}"

echo "${0}: starting the application"

E2E_OUT="${OUT}" node_modules/.bin/electron e2e.entry.mjs 2> "${OUT}/electron-stderr.log"
ELECTRON_CODE="${?}"

REPORT="${OUT}/report.json"

if [ ! -f "${REPORT}" ]; then
  echo "${0} error: no report (${REPORT}), the application did not start. stderr:"
  cat "${OUT}/electron-stderr.log"
  exit 1
fi

# the last scenario closed the app in the middle of a copy: give the process a moment, then nothing may be left
sleep 2

node - "${REPORT}" "${ELECTRON_CODE}" <<'NODE'
const fs = require("fs");
const { execSync } = require("child_process");
const [reportFile, electronCode] = process.argv.slice(2);
const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));

let failed = 0;
let passed = 0;
const problems = [];

for (const s of report.scenarios) {
  for (const c of s.checks) {
    if (c.ok) passed++;
    else {
      failed++;
      problems.push(`${s.name}\n      ${c.what}${c.details !== undefined ? `\n      got: ${JSON.stringify(c.details)}` : ""}`);
    }
  }
  if (s.error) {
    failed++;
    problems.push(`${s.name}\n      ${s.error}${s.screenshot ? `\n      screenshot: electron/e2e/out/${s.screenshot}` : ""}`);
  }
}

// checks which can be done only after the application is gone
console.log("\n  after the application quit");
const after = (ok, what, details) => {
  console.log(`    ${ok ? "ok    " : "FAILED"} ${what}`);
  if (ok) passed++;
  else {
    failed++;
    problems.push(`after the application quit\n      ${what}${details !== undefined ? `\n      got: ${JSON.stringify(details)}` : ""}`);
  }
};
after(report.finished === true, "all scenarios ran and the app quit by 'Stop and quit'", { finished: report.finished, error: report.error });
after(electronCode === "0", "exit code of the application is 0", electronCode);
const left = execSync(`pgrep -fl "${report.tmp}" | grep -c rclone || true`).toString().trim();
after(left === "0", "no rclone process survived the application", left);

fs.rmSync(report.tmp, { recursive: true, force: true });

console.log("");
if (failed > 0) {
  console.log(`e2e: FAILED  ${failed} failed, ${passed} passed\n`);
  for (const p of problems) console.log(`  - ${p}\n`);
  console.log("report: electron/e2e/out/report.json");
  process.exit(1);
}
console.log(`e2e: passed  ${passed} checks in ${report.scenarios.length} scenarios`);
NODE
