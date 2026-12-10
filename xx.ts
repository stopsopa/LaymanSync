// github edit  : https://github.com/stopsopa/xx/edit/main/templates/xx.ts

// in order to run any xx command with custom export env var:
// (shopt -s expand_aliases; export ENVFILE=.env.ci; xx "docker up")

// 🚀 -
// ✅ -
// ⚙️  -
// 🗑️  -
// 🛑 -
// to call other xx commands from inside any xx command use:
//    shopt -s expand_aliases && source ~/.bashrc
// after that just do:
//   xx <command_name>
const S = "\\";
const GRAY = "\x1b[38;5;244m",
  BLACK = "\x1b[30m",
  RED = "\x1b[31m",
  GREEN = "\x1b[32m",
  YELLOW = "\x1b[33m",
  BLUE = "\x1b[34m",
  MAGENTA = "\x1b[35m",
  CYAN = "\x1b[36m",
  WHITE = "\x1b[37m",
  BOLD = "\x1b[1m",
  REVERSE = "\x1b[7m",
  RESET = "\x1b[0m";

const enter = `printf '\n${GREEN}Press Enter to continue (any other key exits)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ -n "$k" ]&&exit 0;`;

const esc = `printf '\n${GREEN}Press any key to continue (Esc to exit)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ "$k" = "$(printf '\\033')" ]&&exit 0;`;

type Command = {
  // required. Shell script, written to xx_generated.sh and executed with /bin/bash
  command: string;
  // default: name of the command. Shown under the menu for the selected row
  description?: string;
  // default: false = run straight away
  // true = ask "Run command?" first (XX_CONFIRM=false skips the question)
  confirm?: boolean;
  // default: false = executed with /bin/bash as a separate process
  // true = sourced in the current shell (cd, export, source venv/bin/activate stay after it ends)
  source?: boolean;
  // default: 0. Lower goes first: negative = top, positive = bottom
  // commands with the same order stay in the order of this file
  order?: number;
};

type Commands = Record<string, Command>;

type Ctx = {
  // arguments given after the name of the command: xx <name> [args]
  args: string[];
  // directory xx was called in. The script of the command is executed there,
  // also when this file lives somewhere else (xx --config <path>, XX_CONFIG)
  cwd: string;
  // absolute path of this file
  configPath: string;
  // absolute path of the directory of this file, to reach files living next to it:
  //   command: `/bin/bash "${ctx.configDir}/xx/tool.sh" "\${@}"`
  configDir: string;
};

export default (setup: Commands, ctx: Ctx): Commands => {
  return {
    help: {
      command: `
set -e  
        
cat <<EEE

  🐙 GitHub: $(git ls-remote --get-url origin | awk '{\$1=\$1};1' | tr -d '\\n' | sed -E 's/git@github\\.com:([^/]+)\\/(.+)\\.git/https:\\/\\/github.com\\/\\1\\/\\2/g')

-- DEV NOTES --

/bin/bash electron/download-bins.sh
  # WARNING: run this at least once
  # bring binary for our OS and architecture

  launch the app for manual testing:
    xx "app dev"   # hot reload (vite + electron) with DevTools
    run first (once): xx install   # node modules + electron binary + rclone binary + global c8
    NOTE: changes in electron/src/main or electron/src/preload need restart of "app dev"

  dev server (xx "dev server"):
    http://localhost:4286/
    http://localhost:4286/public/download.html

-- TESTS --

  /bin/bash ts.sh --test   unit tests (xx test prints the commands)
  xx e2e                   end to end tests: builds, starts the real app and clicks through it on temporary
                           directories (config validation, pre-flight, copy, delete dialog, Stop, quit during a sync)
                           xx e2e --no-build: without building first. Scenarios: electron/e2e/harness.mjs

-- RELEASE --

  xx publish               new tag (patch / minor / major) pushed: github actions build and publish the release
                           (before it: section "## <new tag>" in changelog.md)
                           the only way to release, the script behind it: tag.sh (instruction at its top)
  xx "release notes preview" v2.2.3
                           the body of the release page for that tag, without releasing

EEE

      `,
      description: "Status of all things",
      source: false,
      confirm: false,
    },
    [`app dev`]: {
      command: `
set -e

if [ ! -f "electron/node_modules/electron/path.txt" ] || [ ! -d "electron/bin" ]; then
  echo "dependencies are missing or incomplete, run first: xx install"
  exit 1
fi

cat <<EEE

  starting vite (http://localhost:5173) + electron with DevTools
  renderer changes hot reload, for changes in src/main or src/preload stop (ctrl+c) and run again

EEE

/bin/bash electron/dev.sh
`,
      description: `launch app for manual testing - dev mode with hot reload`,
      confirm: false,
    },
    [`npm`]: {
      command: `
cat <<EEE

npm install -g c8 

EEE

`,
      description: `npm`,
      confirm: false,
    },
    [`ts`]: {
      command: `
cat <<EEE

/bin/bash ts.sh [path to *.ts file]

EEE

`,
      description: `run typescript`,
      confirm: false,
    },
    [`test`]: {
      command: `
cat <<EEE

/bin/bash ts.sh --test
/bin/bash ts.sh --test electron/tools/categorizeFrameRate.test.ts

EEE

`,
      description: `test`,
      confirm: false,
    },
    [`e2e`]: {
      command: `
set -e

/bin/bash electron/e2e/e2e.sh "\$@"
`,
      description: `end to end tests: build + start the real app + click through it on temporary directories (--no-build: skip the build). A window appears for about half a minute`,
    },
    [`type`]: {
      command: `
TSC="electron/node_modules/.bin/tsc"

if [ ! -f "\${TSC}" ]; then

  echo "<% name %> error: \${TSC} not found, run first: /bin/bash electron/install.sh"

  exit 1
fi

# electron/src/renderer/components/Footer.tsx imports version.json which is generated (not in git)
node electron/scripts/generate-version.js || exit 1

FAILED=""

echo -e "\\n${BOLD}renderer${RESET}              electron/tsconfig.app.json"
"\${TSC}" --noEmit --pretty -p electron/tsconfig.app.json || FAILED="\${FAILED} renderer"

echo -e "\\n${BOLD}vite config${RESET}           electron/tsconfig.node.json"
"\${TSC}" --noEmit --pretty -p electron/tsconfig.node.json || FAILED="\${FAILED} vite-config"

echo -e "\\n${BOLD}main, preload, tools${RESET}  electron/tsconfig.electron.json"
"\${TSC}" --noEmit --pretty -p electron/tsconfig.electron.json || FAILED="\${FAILED} electron"

echo -e "\\n${BOLD}scripts, tools tests${RESET}  tsconfig.json"
"\${TSC}" --noEmit --pretty -p tsconfig.json || FAILED="\${FAILED} scripts"

if [ -n "\${FAILED}" ]; then

  echo -e "\\n${RED}<% name %> error: typecheck failed in:\${FAILED}${RESET}\\n"

  exit 1
fi

echo -e "\\n${GREEN}typecheck passed${RESET}\\n"
`,
      description: `typecheck (no emit) all typescript: renderer, vite config, main + preload + tools, root and .github scripts, tests`,
    },
    [`coverage`]: {
      command: `   
FILE="coverage/index.html"
if [ ! -f "\${FILE}" ]; then

  cat <<EEE

  file >\${FILE}< doesn't exist
  
  to generate manually

EEE
  
  exit 1
fi  

FILE="file://\$(realpath "\${FILE}")"   

cat <<EEE

Ways to open:
    open "\${FILE}"
    open -a "Google Chrome" "\${FILE}"

EEE

echo -e "\\n      Press enter to continue\\n"
read

open "\${FILE}"
      `,
      confirm: false,
    },

    [`install`]: {
      command: `
set -e

# 1. node dependencies
/bin/bash electron/install.sh

# 2. electron binary - package managers can skip electron's postinstall script
#    (pnpm does unless approved), then "electron" fails with
#    "Electron failed to install correctly"
if [ ! -f "electron/node_modules/electron/path.txt" ]; then
  echo "electron binary is missing - downloading"
  (cd electron && node node_modules/electron/install.js)
fi

# 3. rclone binary for this OS and architecture
if [ ! -d "electron/bin" ]; then
  /bin/bash electron/download-bins.sh
fi

# 4. c8 globally - coverage tool used by: /bin/bash ts.sh --test
if ! command -v c8 > /dev/null 2>&1; then
  echo "c8 is missing - npm install -g c8"
  npm install -g c8
fi

cat <<EEE

  ✅ dependencies ready
    electron: \$(cd electron && npx electron --version)
    rclone:   \$(find electron/bin -type f)
    c8:       \$(c8 --version)

  now: xx "app dev"

EEE
`,
      description: `install all dependencies: node modules, electron binary, rclone binary, global c8`,
      confirm: false,
    },
    [`dev server`]: {
      command: `
PORT="4286"
cat <<EEE

    http://localhost:\${PORT}
EEE

echo -e "\n      Press enter to continue\n"
read

TARGET="./"

# detect python version and run one or another version
cd "\${TARGET}"
if python3 -c "import http.server" > /dev/null 2>&1; then
    echo -e "\nrunning: python3 -m http.server \${PORT}\n"
    python3 -m http.server \${PORT}
elif python -c "import http.server" > /dev/null 2>&1; then
    echo -e "\nrunning: python -m http.server \${PORT}\n"
    python -m http.server \${PORT}
elif python -c "import SimpleHTTPServer" > /dev/null 2>&1; then
    echo -e "\nrunning: python -m SimpleHTTPServer \${PORT}\n"
    python -m SimpleHTTPServer \${PORT}
else
    echo -e "\nPython http server module not found\n"
    exit 1
fi
`,
      confirm: false,
    },
    [`release notes preview`]: {
      command: `
set -e

TAG="\${1:-v0.0.0}"

# the same call the release workflow does (.github/workflows/release.yml, job create-release)
/bin/bash bash/release_notes.sh "\${TAG}" stopsopa/LaymanSync "\$(git rev-parse --abbrev-ref HEAD)"
`,
      description: `print the body of the github release page. Optional argument: tag, to see its section of changelog.md, e.g. xx "release notes preview" v2.2.3`,
      confirm: false,
    },
    [`publish`]: {
      command: `
set -e
/bin/bash tag.sh "\$@"
`,
      description: `create and push new tag (choose patch / minor / major, or: xx publish patch), github actions will build and publish the release`,
      confirm: false,
    },
    ...setup,
  };
};
