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
    xx "app dev"   # hot reload (vite + electron), use this one day to day
    xx "app run"   # full production build, then electron against it
    run first (once): xx install   # node modules + electron binary + rclone binary + global c8
    NOTE: changes in electron/src/main or electron/src/preload need restart of "app dev"

  dev server (xx "dev server"):
    http://localhost:4286/
    http://localhost:4286/public/download.html

# ---- maintanance
Normally when you push changes just follow the pipeline and decide if you want to go all the way to the release

at the end of the pipeline the [branch]/download.html will be generated if release will be triggered

You might though create [branch]/download.html manually:

by triggering workflow "Deploy branches to GitHub Pages" 
WARNING; be careful though to trigger right branch with correct tag

EEE

      `,
      description: "Status of all things",
      source: false,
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
    [`type`]: {
      command: `
# typescript type checking of everything that can be checked, nothing is emitted (--noEmit)
# every group is checked even if previous one failed, exit code 1 if any of them failed

# NODE_OPTIONS from the shell (e.g. --inspect) would attach debugger to every tsc run
export NODE_OPTIONS=""

TSC="electron/node_modules/.bin/tsc"

if [ ! -f "\${TSC}" ]; then
  echo "\${TSC} not found, run first: xx install"
  exit 1
fi

FAILED=""

function check {
  local NAME="\${1}"
  shift
  printf '\n${BOLD}type check: %s${RESET}\n' "\${NAME}"
  if "\${@}"; then
    printf '${GREEN}  ok${RESET}\n'
  else
    printf '${RED}  FAILED${RESET}\n'
    FAILED="\${FAILED}\n  - \${NAME}"
  fi
}

# 1-4: projects defined by tsconfig files in electron/
check "renderer (electron/tsconfig.app.json)" "\${TSC}" -p electron/tsconfig.app.json --noEmit

check "vite config (electron/tsconfig.node.json)" "\${TSC}" -p electron/tsconfig.node.json --noEmit

check "main process + tools + shared (electron/tsconfig.main.json)" "\${TSC}" -p electron/tsconfig.main.json --noEmit

check "preload + shared (electron/tsconfig.preload.json)" "\${TSC}" -p electron/tsconfig.preload.json --noEmit

# 5: files of electron/src/tools excluded from tsconfigs above: *.test.ts, *.run.ts, cli.ts
check "tools: tests, *.run.ts, cli.ts (no tsconfig)" "\${TSC}" --noEmit --target ESNext --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --typeRoots electron/node_modules/@types --types node electron/src/tools/*.ts

# 6: typescript outside of electron/ - executed directly by node (ts.sh), not covered by any tsconfig
check "root: xx.ts, stream.ts, .github/generate_download_helper/*.ts (no tsconfig)" "\${TSC}" --noEmit --target ESNext --module ESNext --moduleResolution bundler --strict --skipLibCheck --allowImportingTsExtensions --typeRoots electron/node_modules/@types --types node xx.ts stream.ts .github/generate_download_helper/*.ts

if [ -n "\${FAILED}" ]; then
  printf '\n${RED}type check failed for:${RESET}'
  printf "\${FAILED}\n\n"
  exit 1
fi

printf '\n${GREEN}all type checks passed${RESET}\n\n'
`,
      description: `typescript type checking of everything: renderer, main, preload, tools (with tests), root *.ts`,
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
    [`app run`]: {
      command: `
set -e

if [ ! -f "electron/node_modules/electron/path.txt" ] || [ ! -d "electron/bin" ]; then
  echo "dependencies are missing or incomplete, run first: xx install"
  exit 1
fi

cat <<EEE

  full build (npm run build) and then launching electron against built files
  closest to what user gets, without packaging to dmg/exe

EEE

/bin/bash electron/compile.sh

(cd electron && npx electron .)
`,
      description: `launch app for manual testing - from production build`,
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

    ...setup,
  };
};
