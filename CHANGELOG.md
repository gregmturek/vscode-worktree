# Changelog

Each release adds a section here and tags `main` with its version, which matches `version` in `package.json`. Each section says what to run after updating to it.

## 1.0.3 (2026-12-06)

- A window's title counts, under 💬, the agent sessions open in it that no other symbol counts, as in `🔔1 ⏳1 💤1 💬2`: its Claude Code tabs, and its `opencode` terminals while OpenCode runs in them. A session you've looked at now turns from 🔔 into 💬 and leaves the title when you close its tab, so only a window with no session open shows no count.

After installing, run **Developer: Reload Window** in each open VS Code window.

## 1.0.2 (2026-12-06)

- A window's title counts, under 💤, the Claude Code sessions whose turn ended while background commands or subagents they started still run, as in `🔔1 ⏳1 💤1`. Such a session takes a prompt right away, and starts a turn by itself when the work finishes. Before, a session like that counted under 🔔 until you looked at its window, and then not at all.
- `agent-status ls` shows how many background commands and subagents a finished turn left running.

After installing, run **Developer: Reload Window** in each open VS Code window. Claude Code sessions already running need no restart: their hooks run the clone's `bin/agent-status`, so each records its background work from its next turn on.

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
