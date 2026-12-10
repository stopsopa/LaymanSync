/**
 * End to end tests of the application: the REAL main process, preload and built renderer are started,
 * the window is driven through webContents.executeJavaScript (clicks on real buttons) and the results
 * are checked in the window AND on the disk (files copied / deleted, rclone processes).
 *
 * Run: /bin/bash electron/e2e/e2e.sh   (xx e2e)   - see the top of that file. CI: .github/workflows
 *
 * Nothing of the user is touched:
 *   - userData is a new temporary directory (the config you use in the app is not read nor changed)
 *   - every source / destination directory is created in a new temporary directory
 *   - native dialogs (file picker, "A sync is running. Stop it and quit?") are replaced by stubs
 *     which return what the scenario queued - a native dialog can't be clicked from a script
 *
 * Adding a scenario: add `await scenario("name", async () => { ... })` in scenarios() below.
 * The last scenario closes the application, new ones go before it.
 */
import { app, dialog, BrowserWindow } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const OUT = process.env.E2E_OUT;
if (!OUT) {
  console.error("e2e/harness.mjs error: E2E_OUT is not defined, run it through e2e/e2e.sh");
  process.exit(1);
}

// how many small files the "long" copy has. It has to still run when Stop is pressed
const BIG = Number(process.env.E2E_BIG_FILES || 40000);
const TIMEOUT_TOTAL_MS = Number(process.env.E2E_TIMEOUT_MS || 240000);

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "laymansync-e2e-")));
const USER_DATA = path.join(TMP, "userData");
const CONFIG = path.join(TMP, "config.json");
const LAST_PATH = path.join(USER_DATA, "last-config-path.json");
fs.mkdirSync(USER_DATA);
app.setPath("userData", USER_DATA);

// ---------------------------------------------------------------- native dialogs
const queue = { messageBox: [], openDialog: [] };
const seen = { messageBox: [] };

dialog.showMessageBoxSync = (_window, options) => {
  seen.messageBox.push(options.message);
  if (queue.messageBox.length === 0) throw new Error(`unexpected native dialog: ${options.message}`);
  return queue.messageBox.shift();
};
dialog.showOpenDialog = async () => {
  if (queue.openDialog.length === 0) return { canceled: true, filePaths: [] };
  return { canceled: false, filePaths: [queue.openDialog.shift()] };
};

// ---------------------------------------------------------------- report
const report = { tmp: TMP, big: BIG, scenarios: [], finished: false };
let current = null;

function save() {
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
}

function check(ok, what, details) {
  current.checks.push({ ok: !!ok, what, ...(ok || details === undefined ? {} : { details }) });
  console.log(
    `    ${ok ? "ok    " : "FAILED"} ${what}${ok || details === undefined ? "" : `\n           got: ${JSON.stringify(details)}`}`,
  );
}
const equal = (actual, expected, what) =>
  check(JSON.stringify(actual) === JSON.stringify(expected), what, { actual, expected });

// ---------------------------------------------------------------- disk helpers
const dir = (...parts) => path.join(TMP, ...parts);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkdir(name, files = {}) {
  fs.mkdirSync(dir(name), { recursive: true });
  for (const [file, content] of Object.entries(files)) fs.writeFileSync(dir(name, file), content);
  return dir(name);
}

function countFiles(p) {
  let n = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true }))
    n += e.isDirectory() ? countFiles(path.join(p, e.name)) : 1;
  return n;
}

// rclone processes started by this run (their command line has the temporary directory in it)
function rcloneProcesses() {
  if (process.platform === "win32") return -1; // not supported by these tests yet
  return Number(execSync(`pgrep -fl "${TMP}" | grep -c rclone || true`).toString().trim());
}

// ---------------------------------------------------------------- window helpers
let win = null;
const js = (code) => win.webContents.executeJavaScript(code);

async function waitFor(what, fn, timeout = 20000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await fn();
    if (last) return last;
    await sleep(150);
  }
  throw new Error(`timeout (${timeout}ms) waiting for: ${what}`);
}

const STATUS =
  "(WAITING IN QUEUE|SYNCING: \\\\d+%|PREVIEW: \\\\d+%|PREVIEW FINISHED[^\\\\n]*|FINISHED[^\\\\n]*|ERROR OCCURRED|STOPPED BY USER[^\\\\n]*|SKIPPED[^\\\\n]*)";
// status text of every entry, top to bottom. In upper case: the scenarios do not depend on the letter case of the UI
const labels = () =>
  js(
    `[...document.querySelectorAll('.config-item-card')].map(c => ((c.innerText.match(new RegExp("${STATUS}", "i")) || [null])[0] || "").toUpperCase() || null)`,
  );
const bodyText = () => js(`document.body.innerText`);
// { exists, disabled } of the first button whose text matches
const button = (re) =>
  js(
    `(() => { const b = [...document.querySelectorAll('button')].find(b => ${re}.test(b.textContent.trim())); return b ? { exists: true, disabled: b.disabled, text: b.textContent.trim() } : { exists: false }; })()`,
  );
async function click(re) {
  const done = await js(
    `(() => { const b = [...document.querySelectorAll('button')].find(b => ${re}.test(b.textContent.trim())); if (!b || b.disabled) return false; b.click(); return true; })()`,
  );
  if (!done) throw new Error(`button ${re} not found or disabled`);
}
const START = "/^Start (Sync|Copy)$/";
// the open dialog of the app (<popover-modal>): its title, focused button, texts of its buttons
const modal = () =>
  js(
    `(() => { const m = [...document.querySelectorAll('popover-modal')].find(m => m.matches(':popover-open')); if (!m) return null; return { text: m.textContent.replace(/\\s+/g, ' ').trim(), buttons: [...m.querySelectorAll('button')].map(b => b.textContent.trim()), focused: document.activeElement ? document.activeElement.textContent.trim() : null }; })()`,
  );
const clickInModal = (text) =>
  js(
    `[...document.querySelectorAll('popover-modal')].find(m => m.matches(':popover-open')).querySelectorAll('button').forEach(b => { if (b.textContent.trim() === ${JSON.stringify(text)}) b.click(); })`,
  );

/** New content of the config + restart of the renderer (the app restores the last config), ends on step 2 "Execute" */
async function openConfig(entries, { step2 = true } = {}) {
  fs.writeFileSync(CONFIG, typeof entries === "string" ? entries : JSON.stringify(entries, null, 2));
  fs.writeFileSync(LAST_PATH, JSON.stringify({ lastPath: CONFIG }));
  const loaded = new Promise((r) => win.webContents.once("did-finish-load", r));
  win.webContents.reload();
  await loaded;
  await waitFor("wizard rendered", () => js(`document.querySelectorAll('.wizard-step').length === 2`));
  await sleep(400); // restoring of the last config path is asynchronous
  if (step2) {
    await js(`document.querySelectorAll('.wizard-step')[1].click()`);
    await waitFor("step 2 (Execute) shown", async () => (await bodyText()).includes("Sync Configurations"));
    await sleep(300); // first pre-flight answer
  }
}

async function scenario(name, fn) {
  current = { name, checks: [], error: null };
  report.scenarios.push(current);
  console.log(`\n  ${name}`);
  try {
    await fn();
  } catch (e) {
    current.error = String((e && e.stack) || e);
    console.log(`    FAILED (exception) ${current.error}`);
    try {
      const file = `failed-${report.scenarios.length}.png`;
      fs.writeFileSync(path.join(OUT, file), (await win.webContents.capturePage()).toPNG());
      current.screenshot = file;
    } catch {
      // window is gone
    }
  }
  save();
}

// ---------------------------------------------------------------- scenarios
async function scenarios() {
  const src = mkdir("src", { "keep.txt": "x", "second.txt": "y" });

  await scenario("config: a file which is not a config is refused and left untouched (SC-02)", async () => {
    await openConfig("[null]", { step2: false });
    const text = await bodyText();
    check(!text.includes("Active Configuration"), "broken config from the previous start is not restored");
    check(text.toUpperCase().includes("SELECT EXISTING CONFIGURATION"), "the app shows step 1, it did not crash");

    const foreign = dir("foreign.json");
    fs.writeFileSync(foreign, '{"name":"not a config"}');
    queue.openDialog.push(foreign);
    await js(`document.querySelector('.config-action-trigger').click()`);
    await waitFor("reason shown", async () =>
      (await bodyText()).includes("This file cannot be used as a configuration"),
    );
    const after = await bodyText();
    check(after.includes("Config must be a JSON array of entries."), "the reason is shown");
    equal((await button("/^Next Step/")).exists, false, "no 'Next Step' button for an invalid file");
    equal(fs.readFileSync(foreign, "utf8"), '{"name":"not a config"}', "the file was not modified");
  });

  await scenario("security: the page can't reach files, other sites or inline code (SC-13)", async () => {
    await openConfig([{ source: src, target: mkdir("security-dst") }]);
    const api = await js(`Object.keys(window.electronAPI)`);
    check(
      !api.includes("readJsonSync") && !api.includes("writeJsonSync") && !api.includes("getUserDataPath"),
      "the generic file API is gone",
      api,
    );

    const victim = dir("not-a-config.json");
    const write = await js(`window.electronAPI.writeConfigSync(${JSON.stringify(victim)}, [])`);
    equal(write.ok, false, "writing a .json the user did not pick is refused");
    check(!fs.existsSync(victim), "that file was not created");
    fs.writeFileSync(victim, '{"secret":1}');
    const read = await js(`window.electronAPI.readConfigSync(${JSON.stringify(victim)})`);
    equal(read.data, null, "reading a .json the user did not pick gives nothing");
    equal(
      (await js(`window.electronAPI.writeConfigSync(${JSON.stringify(CONFIG)}, [])`)).ok,
      true,
      "the picked config can be written",
    );
    equal(
      (await js(`window.electronAPI.setLastConfigPath(${JSON.stringify(victim)})`)).ok,
      false,
      "a foreign path can't be stored as the last config",
    );

    equal(await js(`window.open("https://example.com") === null`), true, "window.open is denied");
    equal(BrowserWindow.getAllWindows().length, 1, "no second window");
    const before = win.webContents.getURL();
    await js(`setTimeout(() => { location.href = "https://example.com/"; }, 0); true`);
    await sleep(800);
    equal(win.webContents.getURL(), before, "navigation to another site is refused");

    // Content-Security-Policy of the build (these two attempts are reported by the browser as console errors)
    equal(
      await js(`(() => { try { return new Function("return 1")(); } catch (e) { return "blocked"; } })()`),
      "blocked",
      "eval / new Function is blocked",
    );
    await js(
      `(() => { const s = document.createElement("script"); s.textContent = "window.__inline = 1"; document.head.appendChild(s); })()`,
    );
    equal(await js(`window.__inline === undefined`), true, "an injected inline script does not run");
    current.console = []; // expected: the two blocked attempts above
  });

  await scenario("tooltips: every hover text of the Execute step opens", async () => {
    await openConfig([{ source: src, target: mkdir("tooltips-dst"), delete: true }]);
    // The hover is a dispatched event, not a moved mouse: a window which is not in front does not get
    // reliable mouse moves, and its timers are slowed down - hence waitFor and not a fixed time.
    const tipOf = async (selector) => {
      await js(
        `(() => { document.querySelectorAll('[popover]').forEach(p => { if (p.matches(':popover-open')) p.hidePopover(); }); })()`,
      );
      const found = await js(
        `(() => { const e = ${selector}; if (!e) return false; e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); return true; })()`,
      );
      if (!found) return null;
      const read = () =>
        js(
          `([...document.querySelectorAll('[popover]')].find(p => p.matches(':popover-open')) || { textContent: '' }).textContent.trim()`,
        );
      return waitFor(`tooltip of ${selector}`, read, 6000).catch(() => "");
    };
    const starts = async (selector, text, what) => {
      const tip = await tipOf(selector);
      check(typeof tip === "string" && tip.startsWith(text), what, tip);
    };
    await starts(`document.querySelector('.row-existence')`, "Directory exists", "folder exists icon");
    await starts(
      `document.querySelector('.checkbox-wrapper')`,
      "Warning: This flag will delete files",
      "delete checkbox",
    );
    await starts(`document.querySelector('.row-handle')`, "Drag to reorder", "drag handle");
    await starts(
      `[...document.querySelectorAll('button')].find(b => /^Start/.test(b.textContent.trim())).parentElement`,
      "Launches the rclone",
      "Start",
    );
    await starts(
      `[...document.querySelectorAll('button')].find(b => /^Preview/.test(b.textContent.trim())).parentElement`,
      "Runs all entries without changing anything",
      "Preview",
    );
    await starts(
      `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Reset').parentElement`,
      "Clears all sync progress",
      "Reset",
    );
    await starts(`document.querySelector('.app-version')`, "Build time:", "version in the footer");
    // the bin button uses the native "interestfor" (hover of a real pointer): its wiring is checked
    const wired = await js(
      `(() => { const b = document.querySelector('button[aria-label="Remove this entry"]'); const t = document.getElementById(b.getAttribute('interestfor')); return !!t && t.getAttribute('popover') === 'hint' && t.textContent.trim(); })()`,
    );
    equal(wired, "Remove this entry", "remove button points to its tooltip");
  });

  await scenario("pre-flight: Start is blocked while an entry has a problem (SC-04)", async () => {
    await openConfig([
      { source: src, target: dir("does-not-exist") },
      { source: src, target: src },
    ]);
    await waitFor("problems shown", async () => (await bodyText()).includes("Destination folder does not exist"));
    const text = await bodyText();
    check(text.includes("Source and destination are the same folder."), "overlap is reported");
    check(text.includes("2 entries have a problem"), "summary next to the buttons");
    equal((await button(START)).disabled, true, "Start is disabled");
  });

  await scenario("copy: files are copied, nothing is deleted, results are cleared on edit (SC-03)", async () => {
    const dst = mkdir("copy-dst", { "extra.txt": "z" });
    await openConfig([{ source: src, target: dst }]);
    equal((await button(START)).text, "Start Copy", "button says 'Start Copy' when no entry deletes");
    await click(START);
    await waitFor("finished", async () => /^FINISHED/.test((await labels())[0] || ""));
    equal(await modal(), null, "no confirmation dialog for a plain copy");
    check(
      fs.existsSync(path.join(dst, "keep.txt")) && fs.existsSync(path.join(dst, "second.txt")),
      "files are in the destination",
    );
    check(fs.existsSync(path.join(dst, "extra.txt")), "extra file of the destination is still there");

    await click("/Add New Entry/");
    await waitFor("two entries", async () => (await labels()).length === 2);
    equal(
      await labels(),
      ["WAITING IN QUEUE", "WAITING IN QUEUE"],
      "results of the run are cleared after the list changed",
    );
    equal(JSON.parse(fs.readFileSync(CONFIG, "utf8")).length, 2, "the new entry is saved in the config file");
  });

  await scenario("delete: asks Yes / No first, No changes nothing, Yes deletes (SC-05)", async () => {
    const dst = mkdir("sync-dst", { "extra.txt": "z" });
    await openConfig([{ source: src, target: dst, delete: true }]);
    equal((await button(START)).text, "Start Sync", "button says 'Start Sync' when an entry deletes");

    await click(START);
    const opened = await waitFor("confirmation dialog", modal);
    check(opened.text.includes("Run in destructive (delete) mode?"), "dialog is shown", opened.text);
    check(opened.text.includes(src) && opened.text.includes(dst), "dialog lists source and destination");
    equal(opened.buttons, ["No", "Yes"], "buttons No / Yes");
    equal(opened.focused, "No", "the safe answer has the focus");

    await clickInModal("No");
    await waitFor("dialog closed", async () => (await modal()) === null);
    await sleep(500);
    equal(await labels(), ["WAITING IN QUEUE"], "No: nothing was started");
    check(fs.existsSync(path.join(dst, "extra.txt")), "No: extra file of the destination is still there");

    await click(START);
    await waitFor("confirmation dialog", modal);
    await clickInModal("Yes");
    await waitFor("finished", async () => /^FINISHED/.test((await labels())[0] || ""));
    check(fs.existsSync(path.join(dst, "keep.txt")), "Yes: files are copied");
    check(!fs.existsSync(path.join(dst, "extra.txt")), "Yes: extra file of the destination is deleted");
  });

  await scenario("preview: dry run lists what would happen and changes nothing (SC-17)", async () => {
    const dst = mkdir("preview-dst", { "extra.txt": "z" });
    mkdir("preview-dst/olddir", { "old.txt": "z" });
    await openConfig([{ source: src, target: dst, delete: true }]);
    await click("/^Preview/");
    await waitFor("preview finished", async () => /^PREVIEW FINISHED/.test((await labels())[0] || ""));
    equal(await modal(), null, "no confirmation dialog: a preview deletes nothing");
    check(
      /^PREVIEW FINISHED - NOTHING WAS CHANGED/.test((await labels())[0]),
      "the entry says that nothing was changed",
    );
    check(fs.existsSync(path.join(dst, "extra.txt")), "extra file of the destination is still there");
    check(!fs.existsSync(path.join(dst, "keep.txt")), "nothing was copied");
    const readLog = () => js(`document.querySelector('.config-item-card pre').innerText`);
    const log = await waitFor("log of the preview", async () => {
      const text = await readLog();
      return text.includes("extra.txt") ? text : null;
    }).catch(readLog);
    check(/--dry-run/.test(log), "rclone was started with --dry-run", log);
    check(
      /extra\.txt: Skipped delete as --dry-run is set/.test(log),
      "the log names the file which would be deleted",
      log,
    );
    check(/keep\.txt: Skipped copy as --dry-run is set/.test(log), "the log names the file which would be copied", log);
    check((await bodyText()).includes("Preview finished, nothing was changed"), "summary says it was a preview");

    // deletions: red lines in the log, a count in the entry and in the summary
    const redLines = () =>
      js(
        `[...document.querySelectorAll('.config-item-card .log-line.is-delete')].map(e => e.textContent.replace(/^.*?(INFO|NOTICE)\\s*: /, ''))`,
      );
    const red = (await redLines()).sort();
    equal(
      red.map((line) => line.replace(/ \(size \d+\)$/, "")),
      [
        "extra.txt: Skipped delete as --dry-run is set",
        "olddir/old.txt: Skipped delete as --dry-run is set",
        "olddir: Skipped remove directory as --dry-run is set",
      ],
      "exactly the lines about deleting are red (2 files, 1 directory)",
    );
    equal(
      await js(
        `getComputedStyle(document.querySelector('.log-line.is-delete')).color !== getComputedStyle(document.querySelector('.log-line:not(.is-delete)')).color`,
      ),
      true,
      "they have another color than the other lines",
    );
    await waitFor("count in the entry", async () => (await bodyText()).includes("would delete 2 files and 1 folder"));
    check((await bodyText()).includes("would delete 2 files and 1 folder"), "the entry says how much would be deleted");
    check(
      (await bodyText()).includes("Would be deleted from the destinations: 2 files and 1 folder."),
      "the summary says how much would be deleted",
    );
    equal(
      await js(`document.querySelectorAll('.wizard-step')[1].querySelector('.wizard-dot').textContent`),
      "2",
      "no tick on step 2 after a preview",
    );

    // the real run after it is not a dry run any more
    await click(START);
    await waitFor("confirmation dialog", modal);
    await clickInModal("Yes");
    await waitFor("finished", async () => /^FINISHED/.test((await labels())[0] || ""));
    check(
      !fs.existsSync(path.join(dst, "extra.txt")) && fs.existsSync(path.join(dst, "keep.txt")),
      "the real run after the preview copies and deletes",
    );
    check(!fs.existsSync(path.join(dst, "olddir")), "the real run removed the directory too");
    await waitFor("count in the entry", async () => (await bodyText()).includes("deleted 2 files and 1 folder"));
    const after = await bodyText();
    check(!after.includes("would delete"), "the count of the preview is replaced by the count of the real run");
    check(
      after.includes("Deleted from the destinations: 2 files and 1 folder."),
      "the summary says how much was deleted",
    );
    // the log is repainted by a timer: wait for the lines of the real run
    const realRed = await waitFor("red lines of the real run", async () => {
      const lines = await redLines();
      return lines.length === 3 && lines.every((line) => !line.includes("dry-run")) ? lines : null;
    }).catch(redLines);
    equal(
      realRed.map((line) => line.replace(/^.*: /, "")).sort(),
      ["Deleted", "Deleted", "Removing directory"],
      "the real deletions are red in the log",
    );
  });

  await scenario("progress: the bar moves during one large file, stats are not in the log (SC-07)", async () => {
    const one = mkdir("one-big");
    fs.writeFileSync(path.join(one, "big.bin"), Buffer.alloc(24 * 1024 * 1024, 1));
    const dst = mkdir("one-big-dst");
    // read by electron/src/tools/generateRcloneParams.ts when rclone is started: 24 MiB take about 4 seconds
    process.env.BWLIMIT = "6M";
    // both directories are on one volume: on APFS rclone would "clone" the file in no time (server-side copy)
    // whatever the limit is, and there would be no progress to see. Inherited by the rclone process.
    process.env.RCLONE_LOCAL_NO_CLONE = "true";
    try {
      await openConfig([{ source: one, target: dst }]);
      await click(START);
      const percents = new Set();
      await waitFor(
        "finished",
        async () => {
          const label = (await labels())[0] || "";
          const match = label.match(/^SYNCING: (\d+)%/);
          if (match) percents.add(Number(match[1]));
          return /^FINISHED/.test(label);
        },
        40000,
      );
      const between = [...percents].filter((p) => p > 0 && p < 100);
      check(
        between.length >= 2,
        `progress was reported while the file was being copied (${[...percents].join("%, ")}%)`,
        [...percents],
      );
      equal(fs.statSync(path.join(dst, "big.bin")).size, 24 * 1024 * 1024, "the file is copied completely");
      // The log is repainted by a timer (at most every 250 ms, LogView.tsx) and Chromium slows timers
      // of a window which is not in front down to one per second: wait for it, not a fixed time
      const readLog = () => js(`document.querySelector('.config-item-card pre').innerText`);
      const log = await waitFor("log has the line of the copied file", async () => {
        const text = await readLog();
        return text.includes("big.bin: Copied") ? text : null;
      }).catch(readLog);
      check(log.includes("big.bin: Copied"), "log has the line of the copied file", log);
      check(!/ \/ 24 MiB, /.test(log), "log has no once-per-second stats lines", log);
    } finally {
      delete process.env.BWLIMIT;
      delete process.env.RCLONE_LOCAL_NO_CLONE;
    }
  });

  await scenario("log: only the last 2000 lines are kept and shown (SC-08)", async () => {
    const many = mkdir("many");
    for (let f = 0; f < 3000; f++) fs.writeFileSync(path.join(many, `f${String(f).padStart(4, "0")}.txt`), "x");
    const dst = mkdir("many-dst");
    await openConfig([{ source: many, target: dst }]);
    await click(START);
    await waitFor("finished", async () => /^FINISHED/.test((await labels())[0] || ""), 40000);
    equal(countFiles(dst), 3000, "all 3000 files are copied");
    // Log and counter are repainted by timers (250 ms / 500 ms), which Chromium slows down to one per second
    // for a window which is not in front: wait until both settled on the same number, not a fixed time
    const NOTICE = /^\.\.\. (\d+) older lines are not shown \(the last 2000 are kept\) \.\.\.$/;
    const read = async () => {
      const lines = (await js(`document.querySelector('.config-item-card pre').innerText`)).split("\n");
      const counter = Number(await js(`(document.body.innerText.match(/Hide Logs \\((\\d+)\\)/) || [])[1]`));
      const notice = lines[0].match(NOTICE);
      return { lines, counter, notice, settled: !!notice && Number(notice[1]) + 2000 === counter };
    };
    const seen = await waitFor("log and counter settled", async () => {
      const now = await read();
      return now.settled ? now : null;
    }).catch(read);
    check(!!seen.notice, "first line says how many older lines are not shown", seen.lines[0]);
    equal(seen.lines.length, 2001, "the log has the notice + 2000 lines");
    check(seen.counter > 3000, `the counter shows all lines the entry produced (${seen.counter})`, seen.counter);
    check(seen.settled, "dropped + kept = all lines", { notice: seen.lines[0], counter: seen.counter });
  });

  // source of the two scenarios below: many small files, so the copy takes a few seconds
  const big = mkdir("big");
  for (let d = 0; d < 40; d++) {
    fs.mkdirSync(path.join(big, `d${d}`));
    for (let f = 0; f < BIG / 40; f++) fs.writeFileSync(path.join(big, `d${d}`, `f${f}.txt`), "x");
  }
  const bigDst1 = mkdir("big-dst-1");
  const bigDst2 = mkdir("big-dst-2");

  await scenario("errors: reason in the card, summary of the batch, no tick on step 2 (SC-09)", async () => {
    const okDst = mkdir("errors-ok-dst");
    const gone = mkdir("errors-gone");
    await openConfig([
      { source: big, target: okDst },
      { source: src, target: gone },
    ]);
    await click(START);
    await waitFor("first entry is copying", async () => /^SYNCING/.test((await labels())[0] || ""));
    // the destination of the second entry disappears while the first one runs (a drive which was unplugged)
    fs.rmSync(gone, { recursive: true });
    await waitFor("batch ended", async () => /^(ERROR|FINISHED)/.test((await labels())[1] || ""), 90000);
    equal(
      (await labels()).map((label) => label.replace(/ \(.*$/, "")),
      ["FINISHED", "ERROR OCCURRED"],
      "first entry finished, second failed",
    );
    const text = await bodyText();
    check(
      text.includes(`Not started: Destination folder does not exist: ${gone}`),
      "the reason is shown in the card, in plain words",
      text.slice(0, 1500),
    );
    check(text.includes("Finished: 1 succeeded, 1 failed"), "summary of the batch above the list");
    equal(
      await js(`document.querySelectorAll('.wizard-step')[1].querySelector('.wizard-dot').textContent`),
      "!",
      "step 2 shows '!' instead of the tick",
    );
    equal(countFiles(okDst), BIG, "the entry before the failed one was copied completely");
  });

  await scenario("stop: Stop kills rclone, the rest of the batch is skipped (SC-06)", async () => {
    await openConfig([
      { source: big, target: bigDst1 },
      { source: big, target: bigDst2 },
    ]);
    await click(START);
    await waitFor("first entry is copying", async () => /^SYNCING: [1-9]/.test((await labels())[0] || ""));
    equal(rcloneProcesses(), 1, "one rclone process is running");

    await click("/^Stop$/");
    await waitFor("stopped", async () => /^STOPPED BY USER/.test((await labels())[0] || ""));
    await waitFor("batch ended", async () => !(await button(START)).disabled);
    const result = await labels();
    check(/^STOPPED BY USER AT \d+%/.test(result[0]), "first entry: STOPPED BY USER", result[0]);
    equal(result[1], "SKIPPED - NOT STARTED", "second entry: SKIPPED");
    equal(rcloneProcesses(), 0, "no rclone process is left");
    const copied = countFiles(bigDst1);
    check(copied > 0 && copied < BIG, `copy was interrupted (${copied} of ${BIG} files)`, copied);
    await sleep(1000);
    equal(countFiles(bigDst1), copied, "nothing is copied after Stop");
    equal(countFiles(bigDst2), 0, "second entry copied nothing");
    equal((await button("/^Stop$/")).exists, false, "Stop button is gone");
  });

  await scenario("no errors in the console of the window during all scenarios above", async () => {
    const errors = report.scenarios.flatMap((s) => (s.console || []).map((message) => `${s.name}: ${message}`));
    equal(errors, [], "console of the renderer has no errors (also no Content-Security-Policy violations)");
  });

  // KEEP LAST: it closes the application
  await scenario(
    "close during a sync: asks, 'Keep running' keeps it, 'Stop and quit' kills rclone (SC-06)",
    async () => {
      await click(START);
      await waitFor("first entry is copying", async () => /^SYNCING/.test((await labels())[0] || ""));

      queue.messageBox.push(1); // Keep running
      win.close();
      await sleep(700);
      equal(seen.messageBox, ["A sync is running. Stop it and quit?"], "the question was asked");
      equal(BrowserWindow.getAllWindows().length, 1, "Keep running: the window stays");
      equal(rcloneProcesses(), 1, "Keep running: rclone still runs");

      queue.messageBox.push(0); // Stop and quit
      report.closing = true; // e2e.sh checks after the exit that no rclone was left
      save();
      win.close();
    },
  );
}

// ---------------------------------------------------------------- start
app.on("will-quit", () => {
  if (report.closing) report.finished = true;
  save();
});

setTimeout(() => {
  if (current) current.error = current.error || `the whole run did not finish in ${TIMEOUT_TOTAL_MS}ms`;
  save();
  app.exit(1);
}, TIMEOUT_TOTAL_MS).unref();

let started = false;
app.on("browser-window-created", (_event, window) => {
  if (started) return;
  started = true;
  win = window;
  // errors of the renderer (uncaught exceptions, rejected promises) land in the report of the running scenario
  win.webContents.on("console-message", (event) => {
    if (event.level !== "error") return;
    const target = current || report;
    (target.console ||= []).push(String(event.message).slice(0, 1000));
  });
  win.webContents.once("did-finish-load", async () => {
    try {
      await scenarios();
      // the last scenario closes the app. It did not get that far (it failed before): quit here,
      // otherwise the window would stay open until the limit of the whole run
      if (!report.closing) {
        save();
        app.exit(1);
      }
    } catch (e) {
      report.error = String((e && e.stack) || e);
      console.log(`e2e/harness.mjs error: ${report.error}`);
      save();
      app.exit(1);
    }
  });
});

save();
