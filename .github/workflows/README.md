```

  [ START ] Push to branch OR Manual Trigger
      |
      v
[ Build & Release Pipeline ] (pipeline.yml)
      |
      +--> [ 🧪 Lint, Tests & Base Build ] (Uploads 'built-code')
      |          |
      |          +-- [ 🖱️ End to end tests (macOS) ]   start the real app, click through it (xx e2e)
      |          |                                      a release needs them green
      |          |
      |          +-- [ 🛡️ Test Gate ] (Human Click) --> [ 🍴 Test Build ]
      |          |
      |          +-- [ 🛡️ QA Gate   ] (Human Click) --> [ 🚧 QA Build ] (Mac/Win binaries)
      |          |
      |          +-- [ 🛡️ Prod Gate ] (Human Click) --> [ 🚀 Bump Version ] (semantic-release)
      |                                                        |
      |                                            (If new version tagged)
      |                                                        |
      |                                                        +--> [ Release Build ] (release.yml)
      |                                                        |         |
      |                                                        |         +--> Official DMG/EXE
      |                                                        |
      |                                                        +--> [ Deploy Pages ] (deploy-pages.yml)
      v
   [ END ]

```

| Workflow Label | File | Grug Description |
| :--- | :--- | :--- |
| **Build & Release Pipeline** | `pipeline.yml` | **START HERE.** Big boss. Run lint, tests and handle gates. |
| **Release Build** | `release.yml` | Heavy lifter. Make DMG and EXE. Called by Boss. |
| **Deploy branches to GitHub Pages** | `deploy-pages.yml` | Make website update. Called by Boss. |
| **Demo - Manual Inputs & Choices** | `demo-choice.yml` | Just for play. Not real release. |
| **pages-build-deployment** | `N/A` | GitHub internal magic for Pages. Ignore. |

# Release

Releases are made by [semantic-release](https://github.com/semantic-release/semantic-release) in the job "Bump Version",
after the Prod Gate is approved. The version comes from the commit messages since the last release:

| Commit message | Release |
| :--- | :--- |
| `fix: ...` | patch (x.y.Z) |
| `feat: ...` | minor (x.Y.0) |
| footer `BREAKING CHANGE: ...` (after an empty line) | major (X.0.0) |
| anything else (`chore:`, `docs:`, no prefix) | no release |

Nothing is released when the end to end tests failed (the job "Bump Version" needs them).

# Trigger manually

Go to Actions tab -> Build & Release Pipeline -> Click Run workflow.
It works the same way when triggered manually or triggered automatically.
