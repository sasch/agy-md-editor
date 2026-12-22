# Project Conventions

## Preview Releases & Branching

- Check for unmerged branches (`git branch --no-merged main` and `git branch -r --no-merged main`) before starting new work.
- Develop every feature or fix on a `feat/<name>` or `fix/<name>` branch off `main`.
- After implementing and verifying locally (`go test -race ./...` and `cd frontend && npm test && npm run build`), commit and push the `feat/**` or `fix/**` branch to `origin`.
- Pushing to `feat/**` or `fix/**` triggers `.github/workflows/preview-release.yml`, which builds Linux and Windows binaries, moves the rolling `preview` tag, and updates the GitHub **Preview** pre-release so the user can test the build before merging to `main`. Always push to trigger the `preview` pre-release when a feature or fix is ready for testing, and report the GitHub Actions / release status.
- Name preview binaries `agy-md-editor-preview` (Linux) and `agy-md-editor-preview.exe` (Windows) in both `.github/workflows/preview-release.yml` and any manual/local preview builds so they can run side-by-side with the stable release without manual renaming and use an isolated Windows WebView2 `localStorage` profile (`%APPDATA%\agy-md-editor-preview.exe.WebView2`).

## Cutting a New Version Release

Whenever releasing a new version (`vX.Y.Z` — minor bump for new features, patch bump for fixes/small tweaks), always update both the version number and the in-app version history across all 9 files before tagging:

1. `main.go` — initial window `Title` (`AGY Markdown Editor vX.Y.Z`)
2. `internal/updater/updater.go` — `AppVersion = "X.Y.Z"`
3. `frontend/package.json` — `"version": "X.Y.Z"`
4. `frontend/package-lock.json` — root `"version"` and `packages[""].version`
5. `frontend/src/App.tsx` — dynamic window title strings and top bar version badge
6. `frontend/src/components/Menu/MenuBar.tsx` — Version History menu item badge
7. `frontend/src/components/Modals/AboutModal.tsx` — About modal version pill
8. `frontend/src/components/Modals/VersionHistoryModal.tsx` — add a new top `vX.Y.Z` entry with the `Current Release` badge and changelog bullets, and demote the previous release from `Current Release` to a standard timeline entry
9. `README.md` — header version, dynamic window title example, and any new feature / shortcut highlights
10. `docs/index.html` & `docs/app.js` — update fallback version (`vX.Y.Z`) and highlight new release features on the GitHub Pages site

After verifying (`go test -race ./...`, `cd frontend && npm test && npm run build`):
- Commit the version bump (`chore(release): bump version to vX.Y.Z and update release notes`), push the feature/fix branch, merge it into `main`, create tag `vX.Y.Z`, and push `main` and `vX.Y.Z` to `origin` to trigger `.github/workflows/release.yml`.
- Verify the GitHub Actions release workflow started and report the run & release links.
