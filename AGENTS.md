# Project Conventions

## Preview Releases & Branching

- Check for unmerged branches (`git branch --no-merged main` and `git branch -r --no-merged main`) before starting new work.
- Develop every feature or fix on a `feat/<name>` or `fix/<name>` branch off `main`.
- After implementing and verifying locally (`go test -race ./...` and `cd frontend && npm test && npm run build`), commit and push the `feat/**` or `fix/**` branch to `origin`.
- Pushing to `feat/**` or `fix/**` triggers `.github/workflows/preview-release.yml`, which builds Linux and Windows binaries, moves the rolling `preview` tag, and updates the GitHub **Preview** pre-release so the user can test the build before merging to `main`. Always push to trigger the `preview` pre-release when a feature or fix is ready for testing, and report the GitHub Actions / release status.
