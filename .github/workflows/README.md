```

  [ START ] Push to a branch OR Manual Trigger
      |
      v
[ Build Pipeline ] (pipeline.yml)
      |
      +--> [ 🧪 Tests & Base Build ] (Uploads 'built-code')
                 |
                 +-- [ 🖱️ End to end tests (macOS) ]   start the real app, click through it (xx e2e)
                 |
                 +-- [ 🛡️ Test Gate ] (Human Click) --> [ 🍴 Test Build ]
                 |
                 +-- [ 🛡️ QA Gate   ] (Human Click) --> [ 🚧 QA Build ] (Mac/Win binaries, not published)


  [ START ] /bin/bash tag.sh   (xx publish)   <-- THE ONLY WAY TO RELEASE
      |
      |  creates and pushes tag vX.Y.Z
      v
[ Release Build ] (release.yml)
      |
      +--> [ 🧪 Tests & Build ] + [ 🖱️ End to end tests ] --> [ 📝 Create GitHub Release ] --> [ 🏗️ Package x4 ] Official DMG/EXE
                                                                          |
                                                                          +--> [ Deploy Pages ] (deploy-pages.yml)

```

| Workflow Label | File | Grug Description |
| :--- | :--- | :--- |
| **Build Pipeline** | `pipeline.yml` | Every push. Run tests and handle gates. Never release. |
| **Release Build** | `release.yml` | Heavy lifter. Make DMG and EXE. Start only by pushed tag `vX.Y.Z`. |
| **Deploy branches to GitHub Pages** | `deploy-pages.yml` | Make website update. Every push to main/multiple, and called by Release Build. |
| **Demo - Manual Inputs & Choices** | `demo-choice.yml` | Just for play. Not real release. |
| **pages-build-deployment** | `N/A` | GitHub internal magic for Pages. Ignore. |

# Release

The only way: from the root of the project

```sh
/bin/bash tag.sh           # choose patch / minor / major from a list
/bin/bash tag.sh patch     # or: xx publish patch
```

Before it: add section `## <new tag>` to `changelog.md`, it becomes the top of the release page
(preview: `xx "release notes preview" <new tag>`).

The script shows the previous tag, the new tag and the commit, waits for Enter, then creates and pushes the tag.
The pushed tag starts `release.yml`. The tag is the version of the application.

- The previous tag is the newest one reachable from the current commit: on branch `main` the `v1.x` line continues, on branch `multiple` the `v2.x` line.
- Tag on `main`: regular release. Tag anywhere else: marked as pre-release.
- The workflow which runs is the `release.yml` of the tagged commit.

# Trigger Build Pipeline manually

Go to Actions tab -> Build Pipeline -> Click Run workflow.
It works the same way when triggered manually or triggered automatically. It never releases.
