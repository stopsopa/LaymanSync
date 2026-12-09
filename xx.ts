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

  dev server (xx "dev server"):
    http://localhost:4286/
    http://localhost:4286/public/download.html

EEE

      `,
      description: "Status of all things",
      source: false,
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
