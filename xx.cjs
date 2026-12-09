// to install go to: https://stopsopa.github.io//pages/bash/index.html#xx

// https://stopsopa.github.io/viewer.html?file=%2Fpages%2Fbash%2Fxx%2Fxx-template.cjs
// edit: https://github.com/stopsopa/stopsopa.github.io/blob/master/pages/bash/xx/xx-template.cjs

// 🚀 -
// ✅ -
// ⚙️  -
// 🗑️  -
// 🛑 -
// to call other xx commands from inside any xx command use:
//    shopt -s expand_aliases && source ~/.bashrc
// after that just do:
//   xx <command_name>

module.exports = (setup) => {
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
    run first (once): xx install   # node modules + electron binary + rclone binary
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

cat <<EEE

  ✅ dependencies ready
    electron: \$(cd electron && npx electron --version)
    rclone:   \$(find electron/bin -type f)

  now: xx "app dev"

EEE
`,
      description: `install all dependencies: node modules, electron binary, rclone binary`,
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
