# Worktree

Commands for git worktrees in VS Code on macOS, and counts of the Claude Code and OpenCode sessions working in each window, shown in its title.

## What it's for

A git worktree is a second checkout of a repo, on its own branch, in its own folder, so you can work on several branches at once without stashing or switching. Worktree is for working that way in VS Code: one window per worktree, often with a Claude Code or OpenCode session running in each.

VS Code can already create, open, and delete worktrees. Worktree takes care of the routine around them that VS Code leaves to you:

- **Starting each branch from the latest code.** **Worktree: Create** fetches first, starts a new branch from `origin`'s default branch, such as `main`, or from another branch you pick, copies in the ignored files the repo's `.worktreeinclude` lists, such as `.env`, and opens the new worktree in its own window.
- **Cleaning up.** **Worktree: Delete** removes a worktree and its branch, keeping the branch only when it has commits that aren't on `origin`. **Worktree: Park** handles the branch the same way but keeps the folder and its window, ready for your next branch.
- **Finding your work.** **Worktree: List** shows the worktrees of every repo in the folders you keep them in, marks the ones with uncommitted or unpushed work, and opens the one you pick.
- **Knowing which window needs you.** Each window's title counts its agent sessions, 🔔 for those that finished or are waiting on an answer, ⏳ for those still running, 💤 for those whose turn ended while work they started in the background still runs, and 💬 for the rest of the sessions open in the window, so the **Window** menu in the menu bar and **Window: Switch Window** (Ctrl+W) show where to go next.

These commands run `wt`, which you or an agent can also run in a terminal. Worktrees go in `<main checkout>.worktrees/`, beside the main checkout (the folder you cloned the repo into). VS Code's **Git: Create Worktree** suggests the same folder, so worktrees made either way sit together: `~/repos/app` gets `~/repos/app.worktrees/app`.

If you like how [Conductor](https://www.conductor.build) gives each task its own worktree, but would rather stay in VS Code with the agent extensions you already use, Worktree covers that part. It doesn't replace the rest of Conductor, such as its own agent chat, diff review, and pull request flow. It also works alongside Conductor: **Worktree: List** shows Conductor's workspaces but won't park or delete them, and both apps copy the files a repo's `.worktreeinclude` lists into each new worktree.

## Compared with VS Code's worktree commands

VS Code's built-in Git extension has **Git: Create Worktree**, **Delete Worktree**, **Open Worktree**, and **Migrate Worktree Changes**, and lists a repo's worktrees in Source Control when the `git.detectWorktrees` setting is on. Worktree turns that setting on, and differs from those commands here (as of VS Code 1.145):

| | VS Code | Worktree |
| --- | --- | --- |
| A new branch starts from | The commit the current checkout is on, without fetching | `origin`'s default branch after a fetch, or a branch you pick |
| Picking a branch that's only on `origin` | Checks out its commit with no branch | Creates a local branch that tracks it |
| Ignored files, such as `.env` | Copies or links what the `git.worktreeIncludeFiles` and `git.worktreeSymlinkFolders` settings list | Copies what the repo's `.worktreeinclude` file lists, the file Claude Code and Conductor read |
| After creating | The worktree appears in Source Control for you to open | It opens in a new window |
| The folder | Asks, suggesting `<repo>.worktrees/<branch>` | Named after the repo, not the branch, because Park lets you reuse a folder for your next branch: `<repo>.worktrees/<repo>`, then `_<repo>`, and so on |
| Deleting | Removes the folder and keeps the branch | Also deletes the branch when all of its commits are on `origin`, and otherwise says why it kept it |
| Reusing a folder for the next branch | No command for it | **Worktree: Park**, then **Worktree: Create** into the parked folder |
| Other repos' worktrees | Source Control shows only the repos open in the window | **Worktree: List** covers every repo under the folders you choose |
| Agent sessions | Not shown | Counted in each window's title |
| In a terminal | Plain `git worktree` | `wt`, with the same rules as the commands |

VS Code also runs tasks set to `"runOn": "worktreeCreated"`, which Worktree doesn't. Those tasks, `git.worktreeIncludeFiles`, and `git.worktreeSymlinkFolders` apply only to worktrees VS Code itself creates. If you rely on them, create worktrees with **Git: Create Worktree** and use Worktree for the rest: Park, Delete, and List work on worktrees VS Code made too, from the command palette or with `wt`. VS Code's **Migrate Worktree Changes**, which moves uncommitted changes from one worktree to another, works on any worktree, including ones `wt` made.

## Requirements

- macOS and VS Code (tested with 1.145).
- git, from Xcode's command line tools (`xcode-select --install`).
- jq, which recent macOS includes at `/usr/bin/jq` (macOS 26 does). When it's missing, `./install` offers to install it with Homebrew.
- Node, only to package the extension. `./install` offers to install it with Homebrew when it's missing.
- For the session counts: Claude Code, OpenCode 2 or later, or both.

## Install

```sh
git clone https://github.com/gregmturek/vscode-worktree.git ~/repos/vscode-worktree
cd ~/repos/vscode-worktree
./install
```

`./install` asks a few questions, lists every change it will make with the backup it takes, and asks once more before changing anything. Enter takes the recommended answer shown in brackets. It sets up:

- The extension, in VS Code's default profile. When VS Code has other profiles, it asks which to install into.
- `window.title` and `git.detectWorktrees`, as defaults that come with the extension: the title puts the session counts first, then the folder's path and branch, and Source Control lists each repo's worktrees. Your own value for either setting still wins. If your own `window.title` leaves out `${worktreeAgents}`, or your own `git.detectWorktrees` is off, the extension asks what to do the first time it starts in each profile, and **Worktree: Check Settings** asks again later.
- Claude Code hooks (commands Claude Code runs at points in a session) that record what each session is doing, for the title counts, in the Claude Code folders you pick (`$CLAUDE_CONFIG_DIR`, `~/.claude`, and any other `~/.claude*` folder with a `settings.json`), beside any hooks already there.
- An OpenCode plugin that does the same for OpenCode sessions, when an OpenCode config exists, followed by `opencode reload`.
- The folders **Worktree: List** searches for repos, as the `wt.roots` git setting. The recommended answer is its current value, else `~/repos` when that folder exists.
- The branch prefix **Worktree: Create** suggests for a new branch, as the `wt.branchPrefix` git setting. The recommended answer is its current value, else your GitHub login plus `/` when `gh` is signed in.
- `wt` on the command line: a link in `~/.local/bin` or `~/bin` when either is on your PATH and no other `wt` comes before it, otherwise a line at the end of `~/.zshrc` that puts this clone's `bin/` first on PATH.

Afterwards, run **Developer: Reload Window** in each open VS Code window, and restart any Claude Code session that was already running, since a session reads its hooks when it starts.

Running `./install` again changes only what isn't set up yet, so it's also how you update, as [Updating](#updating) describes.

```
./install [--yes] [--claude-dir <dir>]... [-- <code options>...]
./install --uninstall [--yes] [--claude-dir <dir>]... [-- <code options>...]
```

- `--yes` takes every recommended answer without asking. Without a terminal and without `--yes`, `./install` prints its questions and exits with status 2.
- `--uninstall` undoes what `./install` set up, asking first in the same way.
- `--claude-dir <dir>` names a Claude Code folder for the hooks instead of asking; repeat it for several.
- Options after `--` go to every `code` command `./install` runs, as described under [Setups `./install` can't find](#setups-install-cant-find).
- `CODE` names the VS Code command to use. Otherwise it's `code` on PATH, else the one inside Visual Studio Code.app.

### What it changes, and how to undo it

`./install --uninstall` undoes each of these. Both `./install` and `--uninstall` back up each file before editing it, as `<file>.bak-vscode-worktree-<date>-<time>` beside it.

| Change | Undo by hand |
| --- | --- |
| The `gregmturek.vscode-worktree` extension in each profile you picked | Uninstall it in the Extensions view. Its `window.title` and `git.detectWorktrees` defaults go with it. |
| The `agent-status claude-hook` hooks in `<folder>/settings.json` for each Claude Code folder you picked | Remove those entries, leaving any other hooks. |
| This clone's `opencode-agent-status` folder in `plugins` in `~/.config/opencode/opencode.json` | Remove the entry, then run `opencode reload`. |
| Session files in `~/.local/state/agent-status/`, written by the hooks and the plugin | `rm -rf ~/.local/state/agent-status` |
| `wt.roots` and `wt.branchPrefix` in your global git config | `git config --global --unset wt.roots`, and the same for `wt.branchPrefix` |
| The `~/.local/bin/wt` (or `~/bin/wt`) link, or the PATH line in `~/.zshrc` | Delete the link, or the comment `# wt, from the vscode-worktree clone` in `~/.zshrc` and the `export PATH` line after it. |

`--uninstall` leaves alone the backups, jq and Node if `./install` installed them, and your own `window.title` or `git.detectWorktrees` if you changed it when the extension asked; edit those in Settings.

### Updating

Run `git pull` in the clone, then `./install`, which reinstalls the extension when its files have changed and leaves the rest as it is. [CHANGELOG.md](CHANGELOG.md) says what each version changed and what to run after updating to it, such as **Developer: Reload Window**. Each version is also a tag on `main`, such as `v1.0.0`, so `git checkout v1.0.0` followed by `./install` goes back to it, and `git switch main` followed by `./install` returns to the newest. To hear about new versions, choose **Watch**, then **Custom**, then **Releases** at the top of the repo's GitHub page.

## Worktrees on the command line

Run `wt` from anywhere inside a repo or one of its worktrees. `wt --help` summarizes the commands, and `wt <command> --help` (or `wt help <command>`) describes one.

`wt create [--no-open] [--from <ref>] <branch> [name]` creates a worktree at `<main checkout>.worktrees/<name>` and opens it in a new window with `code -n`, which works when `code` is on PATH (VS Code's **Shell Command: Install 'code' command in PATH** puts it there). `--no-open` skips that. Either way, it prints the worktree's path, and nothing else, on stdout.

- `name` defaults to the repo's name, then `_<repo>`, `__<repo>`, and so on when taken.
- `branch` can be a local branch, a branch on `origin`, or a new branch, which starts from `origin`'s default branch and isn't pushed or set to track a branch on `origin` until you publish it (VS Code's **Publish Branch**, or `git push -u origin <branch>`).
- `--from <ref>` starts a new branch somewhere else: a local branch, `origin/<branch>`, a tag, or a commit. As in git, a bare name means the local branch, so pass `origin/dev` for `origin`'s. `wt` refuses `--from` for a branch that already exists locally or on `origin`, because it checks that branch out instead of creating it.

A new worktree is a fresh checkout, so it lacks the files git ignores, such as `.env`. To have `wt create` copy them from the main checkout, list them in a `.worktreeinclude` file at the root of the main checkout, one pattern per line in `.gitignore` syntax:

```
.env
config/local.json
```

`wt create` copies each file that matches a line and that git ignores, so a tracked file is never copied over. A repo without the file gets nothing copied. Commit the file to share it with everyone who clones the repo, or keep it to yourself by adding the line `.worktreeinclude` to the clone's `.git/info/exclude`. Claude Code and Conductor read the same file for their own worktrees, so one file serves all three. List config files, not dependency or build folders such as `node_modules`: `wt` copies file by file, so a large folder makes creating a worktree slow.

Each worktree gets its own copy, so a later edit to the original in the main checkout doesn't reach worktrees made before it. `wt` never links a folder instead of copying it, because a linked folder is shared by every worktree, and a change made on one branch would reach all of them. It also runs no setup commands, such as installing dependencies, since that would run a repo's commands without asking each time a worktree is made; run them yourself in the new worktree.

`wt park [--keep-branch] [name|branch|path]` finishes a worktree's branch but keeps the folder for the next piece of work. It moves the worktree to the latest commit of `origin`'s default branch with no branch checked out (a detached HEAD), since a branch can be checked out in only one worktree and the main checkout usually has `main`. With no argument it parks the worktree you're in.

- It refuses a worktree with uncommitted or untracked changes, and the main checkout.
- It fetches first, then deletes the branch it moved off under the same rule as `wt rm`, or keeps it with `--keep-branch`. Parking an already parked worktree moves it to the latest default branch.

`wt create --here [--from <ref>] <branch>` starts the next piece of work in the parked worktree you're in, instead of making a new folder, with the same branch and `--from` rules. It refuses a worktree that is on a branch (park it first) or has uncommitted or untracked changes, and copies nothing from `.worktreeinclude`, since the parked worktree still has its own copies.

`wt ls [--all] [--tsv]` (or `wt list`) lists the current repo's checkouts with branch, kind (main checkout, Conductor workspace, or worktree), uncommitted changes, and commits not on `origin`.

- `--all`, which is also the default outside a repo, covers every repo that has more than its main checkout, found at any depth under the folders in the `wt.roots` git setting (colon-separated, such as `~/repos:~/src`). A `WT_ROOTS` environment variable in the same form wins over the setting. It doesn't look for repos inside a repo, and it skips hidden folders, symlinks, and bare repos. A repo's worktrees are found through its main checkout, so worktrees outside these folders still appear.
- `--tsv` prints one tab-separated row per checkout with no grouping or headers, which is what the extension reads. `wt ls --help` lists the fields.

`wt rm [--force] [--keep-branch] <name|branch|path>` (or `wt remove`) removes a worktree and its branch. Give it the worktree's folder name, the branch it has checked out, or its path.

- It refuses a worktree with uncommitted or untracked changes unless given `--force`, and never removes the main checkout.
- It deletes the branch only when every commit on it is on `origin`, and never deletes `origin`'s default branch; otherwise it keeps the branch and says why. `--keep-branch` always keeps it.

The Conductor app keeps its workspaces as worktrees under `~/conductor/workspaces/`. `wt` lists them, but won't park them, start a branch in them with `--here`, or remove them, since Conductor manages their branches; archive them in Conductor instead.

## Worktrees in VS Code

- **Worktree: Create** lists **New branch** first, then the repo's local and `origin` branches, newest first. Picking a branch that's already checked out in a worktree opens that worktree instead. **New branch** asks for the name, with your `wt.branchPrefix` and whatever you typed in the list already filled in and the cursor at the end, so you can finish the name or change the prefix. Next it lists where the new branch can start: `origin`'s default branch first, then local branches, then `origin` branches. If a branch with that name already exists, it skips this list and checks that branch out. When this window's worktree is parked, it asks whether the branch goes there (`wt create --here`, no new window) or in a new folder. For a new folder it asks for the folder name (empty for the default), runs `wt create --no-open`, and opens the result in a new window.
- **Worktree: Park** confirms with the path and branch, runs `wt park` on this window's worktree, and reports what happened to the branch.
- **Worktree: Delete** lists the repo's worktrees by path and branch, with this window's first; the main checkout and Conductor workspaces appear under "Can't delete here". It confirms, warning when changes would be lost, runs `wt rm`, and reports what happened to the branch. Deleting this window's worktree closes the window.
- **Worktree: List** shows `wt ls --all`, grouped by repo with this window's repo first, and opens the picked checkout in a new window.
- **Worktree: Check Settings** asks again about your own `window.title` and `git.detectWorktrees` values when they hide the session counts or the worktrees.

The extension runs the copy of `wt` packaged inside it, so it needs nothing on PATH. It logs each run to the **Worktree** output panel. The `vscodeWorktree.wtPath` setting names a different `wt` to run instead.

## Agent sessions in window titles

A window's title counts the Claude Code and OpenCode sessions working in its folder:

- 🔔 counts sessions that finished their turn, or are waiting for a permission answer or a reply to a question, since that window last had focus.
- ⏳ counts sessions still running.
- 💤 counts Claude Code sessions whose turn ended while background commands or subagents they started still run. Such a session takes a prompt right away, and when the work finishes, Claude Code starts a turn by itself, which counts under ⏳.
- 💬 counts the other sessions open in the window: its Claude Code tabs, and its `opencode` terminals while OpenCode runs in them, less the sessions the symbols above count. A session you've looked at, with nothing running, counts here until you close its tab.

A session can count under 🔔 and 💤 at once: `🔔1 💤1` until you look at its window, then `💤1` until its background work ends. All four look like `🔔1 ⏳1 💤1 💬2`. A window with no session open shows no counts. Three pieces make it work:

- `bin/agent-status` keeps one small JSON file per session in `~/.local/state/agent-status` (or `$AGENT_STATUS_DIR`). Claude Code runs `agent-status claude-hook` from the hooks `./install` adds. A prompt marks the session running. A permission prompt or a question marks it waiting, and the next tool to finish marks it running again. The end of a turn marks it done, along with how many background commands and subagents are still running, from the list Claude Code gives the hook. The end of the session removes the file. `bin/agent-status ls` prints every session's state (with that count beside `done`), how long ago it began, agent, and folder.
- `opencode-agent-status/` is an OpenCode plugin that writes the same files from OpenCode's events. OpenCode also records when you view a session, and a finished session you've already viewed there doesn't count.
- The extension, which starts in every window, watches that folder, counts the sessions whose folder is the window's folder or inside it, and puts the counts in `${worktreeAgents}`, a variable `window.title` can include. It deletes a file whose process has exited or that is more than a week old. Claude Code runs no hook when you interrupt a turn, so the extension also stops counting a turn as running once its transcript shows the interrupt. Nor does it run a hook or start a turn when you stop a background command while the session is idle (in VS Code, from the agent map that Claude Code's new look opens from the task count under the prompt box), so the extension also stops counting the session under 💤 once its transcript holds the stopped command's notification, waiting for your next prompt. For 💬, it counts the window's Claude Code tabs, and checks with `ps` whether an `opencode` process runs under the shell of each terminal named `opencode`, which is how OpenCode's VS Code extension opens it. The status files can't say which window a session's tab is in, or when a tab closes, so 💬 comes from the window itself.

Some limits:

- `${worktreeAgents}` relies on VS Code's `registerWindowTitleVariable` command, which isn't part of the documented extension API. If an update removes it, titles lose the counts, and the **Worktree** output panel says why.
- "Seen" is per window, not per session. Switching to a window marks all of its finished sessions seen, even one in a tab you didn't look at. Claude Code's tab icon still marks each unread session.
- A Claude Code tab closed in VS Code can leave its process running without ending the session, so its file stays until the process exits. Once its window has had focus, a finished one no longer counts.
- Claude Code runs a background subagent's hooks under its session's ID. If the subagent asks for permission while the session is idle, the session counts under 🔔, and once you answer, under ⏳ instead of 💤, until the subagent finishes and Claude Code's turn for it ends.
- If a Claude Code update stops writing the transcript entry for a stopped background command, a session whose command you stopped while it was idle counts under 💤 until your next prompt, the end of the session, or a week.
- Only Claude Code sessions count under 💤. The OpenCode plugin doesn't record background work.
- 💬 matches sessions to tabs by count, not one by one, so a session counted under another symbol that has no tab in this window, such as `claude` running in a terminal, hides one 💬.
- 💬 doesn't count a Claude Code conversation in the side bar rather than a tab, `claude` typed into a terminal, or OpenCode started in a terminal of your own. OpenCode starting or quitting in its terminal shows within 10 seconds.
- The **Window** menu and **Window: Switch Window** list only the windows of one VS Code instance, so instances started with their own data folder keep separate lists.

## Setups `./install` can't find

- **A VS Code started with its own data folder** (`code --user-data-dir <dir>`): pass the same folders after `--`, such as `./install -- --user-data-dir ~/vscode-data --extensions-dir ~/vscode-data/extensions`, and run it once per data folder. Add `--profile <name>` there to pick a profile without being asked.
- **A different branch prefix per folder**: put `wt.branchPrefix` in a git config file that your `~/.gitconfig` includes for that folder with `includeIf`. For example, add this to `~/.gitconfig`, below the `[wt]` section, since git uses the last value it reads:

    ```ini
    [includeIf "gitdir:~/repos/work/"]
        path = ~/.gitconfig-work
    ```

    Then run `git config --file ~/.gitconfig-work wt.branchPrefix yourname/`.
- **A repo whose work branches start from a branch other than its default**, say `dev` instead of `main`: point `origin/HEAD` at that branch with `git remote set-head origin dev`. `wt create` and **Worktree: Create** then start new branches there without `--from`, and `wt park` parks there. The setting belongs to that clone, a fetch leaves it alone, and `git remote set-head origin --auto` resets it to the remote's default.

## Changing Worktree

After editing the extension or `bin/wt`, run `./install` again (it reinstalls when the files differ from the installed copy), then **Developer: Reload Window**. To try `wt` changes without reinstalling, set `vscodeWorktree.wtPath` to this clone's `bin/wt`.

To release a version, bump `version` in `package.json` (major.minor.patch), add a section for it at the top of `CHANGELOG.md` that says what changed and what to run after updating, and merge both to `main`. Then tag that commit `v` plus the version, push the tag, and publish a GitHub release for it with that section as its notes.

## Files

- `install`: sets everything up, and undoes it with `--uninstall`.
- `CHANGELOG.md`: what each version changed, and what to run after updating to it.
- `bin/wt`: creates, parks, lists, and removes worktrees.
- `bin/agent-status`: records each Claude Code session's state from its hooks, and lists every session's.
- `extension.js`, `package.json`, and `.vscodeignore`: the VS Code extension, which runs a copy of `bin/wt` packaged inside it.
- `opencode-agent-status/`: the OpenCode plugin, which records each OpenCode session's state.
## License

MIT. See [LICENSE](LICENSE).
