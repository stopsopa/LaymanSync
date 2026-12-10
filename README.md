# LaymanSyncBulk

A simple, user-friendly, and easy-to-install desktop UI for [rclone](https://rclone.org/).

This tool was created after several friends asked me how to properly back up files to external drives. For non-power users, the simplest approach is to keep all files in a single directory and periodically sync it to an external drive.

In theory, rsync is the ideal solution, but expecting non-technical users to work in a terminal is unrealistic. I looked for GUI frontends for rsync, but found that existing options are either difficult to install, hard to use, or both.

So then I figured that it wouldn't take too much effort to build some simple UI on top of rsync to just help with just that one case -> two directories sync.

Also along the way, I found that not all rsync implementations are equal, and when it comes to cross-OS compatibility, rclone seems to be the better choice in terms of consistency across different operating systems. I really only need a single use case: copying or syncing between two directories.

So instead of rsync which differ per each OS I've decided to use [rclone](https://rclone.org/).

[ver2.webm](https://github.com/user-attachments/assets/52a463f4-c924-488a-9fa2-6887830afde9)

# How it works (bulk mode)

LaymanSyncBulk runs a **list** of copy / sync jobs, one after another. The list lives in a `.json` config file of yours, so the same set of backups can be repeated with two clicks.

1. **Configure** - select an existing config file (click or drag & drop) or create a new one. The app remembers it for the next start.
2. **Execute** - every entry of the config is a card:
   - **Source directory** and **Destination directory** - click or drop a folder. Both have to exist.
   - **Enable Destructive Delete** - off: `rclone copy`, files are only added to the destination. On: `rclone sync`, the destination becomes a mirror of the source: **files which are in the destination but not in the source are deleted**.
   - Drag a card by its handle to change the order. Entries run from the top to the bottom.
   - Every change is saved to the config file at once.
3. **Preview (dry run)** - runs everything with `rclone --dry-run`: nothing is copied or deleted, the log of each entry lists what would be.
4. **Start** - before anything runs, every entry is checked (folders exist, source and destination do not overlap). With delete enabled anywhere, the app lists those entries and asks Yes / No first. **Stop** ends the running entry and skips the rest.

After the run each card shows its result, and a summary says how many entries succeeded.

## Config file

A JSON array, one object per entry. You normally never edit it by hand, the app writes it. Example: [electron/src/renderer/example.json](electron/src/renderer/example.json)

```json
[
  {
    "source": "/Users/me/Documents",
    "target": "/Volumes/Backup/Documents",
    "delete": false
  },
  {
    "source": "/Users/me/Pictures",
    "target": "/Volumes/Backup/Pictures",
    "delete": true
  }
]
```

| Field | Type | Meaning |
| --- | --- | --- |
| `source` | string | absolute path of the directory to copy from |
| `target` | string | absolute path of the directory to copy to |
| `delete` | boolean | `false` (default): copy. `true`: sync, deletes from `target` what is not in `source` |

A file with any other shape is refused by the app and never modified.

# Development

Project was built pretty much in about 2-3 evenings with some extra tunnig and debugging.

From the beginning I didn't want to spend too much time with it but have it working on Mac and Windows. Hence the choice of using Electron.

Electron is not necessarily the lightest stack available. The UI could use fewer resources if written in something closer to the metal. However, using Electron won’t impact the performance of the underlying rclone.

The application is meant to be launched, used, and then closed, so Electron’s overhead doesn’t really matter.

First evening I've prepared bunch of functions in [electron/src/tools](electron/src/tools) with reasonable amount of testing and rest of development of UI was made with Claude 4.5 Sonnet (non-thinking) via [Antigravity](https://antigravity.google/) simply vibecoded with simple [PLAN.md](PLAN.md) as a guide with some tweaking with Gemini 3 Flash and manual testing after.

Once app was doing good enough job and was handling errors properly I don't see any reason to spend more time with it since it was meant from the very beginning to represent finite complexity and not to be over-engineered.

So here it is. I hope you find it useful.

## Key Features

- ✅ **Many pairs of directories in one run** – kept in a config file, executed in order.
- ✅ **Simple Drag & Drop** – Easily select source and destination directories.
- ✅ **Bundled rclone** – No need to install `rclone` separately; it's bundled with the application. Just install the app and you are ready to go.
- ✅ **Copy & Sync Modes** – Toggle between [rclone copy](https://rclone.org/commands/rclone_copy/) and [rclone sync](https://rclone.org/commands/rclone_sync/) (with clear warnings for destructive sync operations).
- ✅ **Preview (dry run)** – see what would be copied and deleted before anything is touched.
- ✅ **Checks before the start** – missing folders and overlapping source / destination are reported, not discovered halfway.
- ✅ **Stop** – the running job can be stopped, and closing the app never leaves `rclone` running in the background.
- ✅ **Real-time Progress** – a progress bar per entry and a summary of the whole run.
- ✅ **Live Logs** – View the output from `rclone` for transparency and troubleshooting.
- ✅ **Clean UI** – in the style of the Google Cloud console.
- ✅ **Cross-Platform** – Built with Electron for consistent performance on macOS and Windows.

## Installation


> [!TIP]
> There is helper page to assist with choosing right binary for your operating system and architecture: https://stopsopa.github.io/LaymanSync/multiple/download.html
> 

... or you can choose right version of binary manually from [Releases](https://github.com/stopsopa/LaymanSync/releases) page for your operating system [Choose binary](https://github.com/stopsopa/LaymanSync/wiki/Choose-binary)

### Windows

Select file:

- **LaymanSyncBulk-x.x.x-x64-setup.exe** for Windows with Intel or AMD processor
- **LaymanSyncBulk-x.x.x-arm64-setup.exe** for Windows with ARM processor

from: [Releases](https://github.com/stopsopa/LaymanSync/releases) page.

Then follow [WINDOWS_SECURITY](WINDOWS_SECURITY.md) file for further instructions.

### Mac

Select file:

- **LaymanSyncBulk-x.x.x-x64.dmg** for older mac with Intel processor
- **LaymanSyncBulk-x.x.x-arm64.dmg** for newer macs with ARM (M1, M2, M3 and so on...) processors

from [Releases](https://github.com/stopsopa/LaymanSync/releases) page.

Then follow [MACOS_SECURITY](MACOS_SECURITY.md) file for further instructions.


## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Credits

- Powered by [rclone](https://rclone.org/).
- Built with [Electron](https://www.electronjs.org/), [React](https://react.dev/), and [Vite](https://vite.dev/).
