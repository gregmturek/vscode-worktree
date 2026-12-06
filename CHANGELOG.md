# Changelog

Each release adds a section here and tags `main` with its version, which matches `version` in `package.json`. Each section says what to run after updating to it.

## 1.0.1 (2026-12-06)

- After **Worktree: Park**, and after **Worktree: Create** puts a branch in a parked worktree, Source Control, the status bar, and the branch in the window title update right away. Before, VS Code could keep showing the old branch until **Git: Refresh**.

After installing, run **Developer: Reload Window** in each open VS Code window.

## 1.0.0 (2026-12-01)

The first release:

- **Worktree: Create**, **Park**, **Delete**, **List**, and **Check Settings** in VS Code's command palette.
- `wt` on the command line, with the same commands.
- Counts of the Claude Code and OpenCode sessions working in each window, in its title.
- `./install`, which sets all of it up, and undoes it with `--uninstall`.

After installing, run **Developer: Reload Window** in each open VS Code window, and restart any Claude Code session that was already running.
