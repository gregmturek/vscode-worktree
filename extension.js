// Worktree: Create picks a branch and a folder name, runs `wt create --no-open`, and opens the result in a new window.
// A new branch's name starts as the repo's `wt.branchPrefix` git setting, editable before it's used, and a pick of
// where it starts follows, passed as `wt create --from` unless it's origin's default branch. When this window's
// worktree is parked, it offers to put the branch there with `wt create --here` instead of making a new folder.
// Worktree: Park confirms and runs `wt park` on this window's worktree.
// Worktree: Delete picks one of the repo's worktrees, confirms, and runs `wt rm`.
// Worktree: List shows every repo's worktrees from `wt ls --all` and opens the one picked.
// Each runs the copy of wt packaged in this extension, or the one the vscodeWorktree.wtPath setting names.
// In every window, ${worktreeAgents} in the window.title setting counts the Claude Code and OpenCode sessions working in
// this window's folders, from the files the agent-status script and its OpenCode plugin keep: 🔔 for sessions that
// finished or are waiting on an answer since this window last had focus, ⏳ for sessions still running, and 💤 for
// Claude Code sessions whose turn ended while background commands or subagents they started still run. A session
// can count under 🔔 and 💤 at once. 💬 counts the rest of the sessions open in this window: its Claude Code tabs, and
// its OpenCode terminals while opencode runs in them, less the sessions the other symbols count.
// package.json sets window.title and git.detectWorktrees as defaults, which a profile's own values override. The first
// time the extension starts in a profile, and on Worktree: Check Settings, it offers to fix an own value that hides
// the counts or the worktrees.
const vscode = require('vscode');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let output;
let extensionPath;

function run(file, args, cwd) {
    return new Promise((resolve) => {
        execFile(file, args, { cwd, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
            resolve({ ok: !error, code: error ? error.code : 0, stdout: stdout.toString(), stderr: stderr.toString() });
        });
    });
}

async function git(cwd, ...args) {
    const r = await run('git', args, cwd);
    return r.ok ? r.stdout : null;
}

async function pickFolder() {
    const folders = vscode.workspace.workspaceFolders || [];
    if (folders.length === 0) return undefined;
    const active = vscode.window.activeTextEditor && vscode.workspace.getWorkspaceFolder(vscode.window.activeTextEditor.document.uri);
    if (active) return active;
    if (folders.length === 1) return folders[0];
    return vscode.window.showWorkspaceFolderPick({ placeHolder: 'Which repo should the worktree come from?' });
}

function realpath(p) {
    try { return fs.realpathSync(p); } catch { return p; }
}

function isConductor(real) {
    return real.startsWith(path.join(os.homedir(), 'conductor') + path.sep);
}

// Returns { path, branch, isMain, isConductor, isParked } for the worktree holding folder, or null.
async function windowWorktree(folder, repo) {
    const top = ((await git(folder.uri.fsPath, 'rev-parse', '--show-toplevel')) || '').trim();
    if (!top) return null;
    const real = realpath(top);
    const wt = repo.worktrees.find((w) => realpath(w.path) === real);
    if (!wt) return null;
    const isMain = real === realpath(repo.main);
    const conductor = isConductor(real);
    return { path: wt.path, branch: wt.branch, isMain, isConductor: conductor, isParked: !wt.branch && !isMain && !conductor };
}

// Returns { main, repo, items, worktrees, prefix, starts } (items for the branch picker, starts for where a new branch
// starts), or null when cwd isn't in a non-bare repo.
async function loadRepo(cwd) {
    const common = await git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    if (!common || path.basename(common.trim()) !== '.git') return null;
    const main = path.dirname(common.trim());

    const checkedOut = new Map();
    const worktrees = [];
    for (const line of ((await git(main, 'worktree', 'list', '--porcelain')) || '').split('\n')) {
        if (line.startsWith('worktree ')) worktrees.push({ path: line.slice('worktree '.length), branch: null });
        if (line.startsWith('branch refs/heads/') && worktrees.length) {
            const wt = worktrees[worktrees.length - 1];
            wt.branch = line.slice('branch refs/heads/'.length);
            checkedOut.set(wt.branch, wt.path);
        }
    }

    const refs = ((await git(main, 'for-each-ref', '--sort=-committerdate', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin')) || '')
        .split('\n').filter(Boolean);
    const local = new Set();
    const items = [];
    for (const ref of refs) {
        if (ref.startsWith('refs/heads/')) {
            const name = ref.slice('refs/heads/'.length);
            local.add(name);
            const where = checkedOut.get(name);
            items.push({ label: name, branch: name, openPath: where, description: where ? `open in ${tildify(where)}` : 'local' });
        }
    }
    for (const ref of refs) {
        if (!ref.startsWith('refs/remotes/origin/')) continue;
        const name = ref.slice('refs/remotes/origin/'.length);
        if (name === 'HEAD' || local.has(name)) continue;
        items.push({ label: name, branch: name, description: 'on origin' });
    }
    let prefix = ((await git(main, 'config', '--get', 'wt.branchPrefix')) || '').trim();
    if (prefix && !prefix.endsWith('/')) prefix += '/';
    return { main, repo: path.basename(main), items, worktrees, prefix, starts: await startItems(main, refs) };
}

// Matches wt create: origin/HEAD's target, else origin/main. Picking it passes no --from, so wt decides.
async function startItems(main, refs) {
    const head = ((await git(main, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD')) || '').trim();
    const defaultStart = head || (refs.includes('refs/remotes/origin/main') ? 'origin/main' : null);
    const items = [];
    if (defaultStart) {
        items.push({ label: defaultStart, description: head ? "origin's default branch" : "default, since origin/HEAD isn't set", from: null });
    }
    const local = refs.filter((r) => r.startsWith('refs/heads/')).map((r) => r.slice('refs/heads/'.length));
    const remote = refs.filter((r) => r.startsWith('refs/remotes/origin/')).map((r) => r.slice('refs/remotes/'.length))
        .filter((name) => name !== 'origin/HEAD' && name !== defaultStart);
    if (local.length) {
        items.push({ label: 'Local branches', kind: vscode.QuickPickItemKind.Separator });
        for (const name of local) items.push({ label: name, from: name });
    }
    if (remote.length) {
        items.push({ label: 'On origin', kind: vscode.QuickPickItemKind.Separator });
        for (const name of remote) items.push({ label: name, from: name });
    }
    return items;
}

function newBranchItem(prefix, typed) {
    const prefill = typed.startsWith(prefix) ? typed : prefix + typed;
    return typed
        ? { label: `$(add) New branch: ${prefill}`, description: 'edit the name next', isNew: true, prefill, alwaysShow: true }
        : { label: '$(add) New branch…', description: prefix ? `starts with ${prefix}` : undefined, isNew: true, prefill, alwaysShow: true };
}

function pickBranch(repo) {
    const { items, prefix } = repo;
    const build = (value) => {
        const typed = value.trim();
        return items.some((i) => i.branch === typed) ? items : [newBranchItem(prefix, typed), ...items];
    };
    return new Promise((resolve) => {
        const qp = vscode.window.createQuickPick();
        qp.placeholder = 'Pick a branch, or New branch to name one';
        qp.matchOnDescription = true;
        qp.items = build('');
        let done = false;
        qp.onDidChangeValue((value) => {
            qp.items = build(value);
        });
        qp.onDidAccept(() => {
            const picked = qp.selectedItems[0];
            done = true;
            qp.hide();
            resolve(picked);
        });
        qp.onDidHide(() => {
            if (!done) resolve(undefined);
            qp.dispose();
        });
        qp.show();
    });
}

// The packaged copy runs through zsh because nothing documents that installing a vsix keeps a file's executable bit.
function runWtCommand(args, cwd) {
    const configured = vscode.workspace.getConfiguration('vscodeWorktree').get('wtPath');
    if (!configured) return run('/bin/zsh', [path.join(extensionPath, 'bin', 'wt'), ...args], cwd);
    return run(configured.startsWith('~/') ? path.join(os.homedir(), configured.slice(2)) : configured, args, cwd);
}

async function openRepo() {
    const folder = await pickFolder();
    if (!folder) {
        vscode.window.showErrorMessage('Worktree: open a folder from a git repo first.');
        return null;
    }
    const repo = await loadRepo(folder.uri.fsPath);
    if (!repo) {
        vscode.window.showErrorMessage(`Worktree: ${folder.uri.fsPath} isn't inside a git repo with a main checkout.`);
        return null;
    }
    return { folder, repo };
}

async function runWt(args, cwd, title) {
    const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title },
        () => runWtCommand(args, cwd),
    );
    output.appendLine(`$ wt ${args.join(' ')}   (in ${cwd})`);
    if (result.stderr) output.append(result.stderr);
    if (result.stdout) output.append(result.stdout);
    if (!result.ok) {
        const lastLine = result.stderr.trim().split('\n').pop() || `exited with ${result.code}`;
        const choice = await vscode.window.showErrorMessage(`Worktree: ${lastLine}`, 'Show Output');
        if (choice) output.show();
    }
    return result;
}

// VS Code's Git extension can miss HEAD moving in a worktree, whose HEAD lives in the main checkout's
// .git/worktrees/<name>/, and then keeps showing the old branch until something makes it re-read.
async function refreshGit(uri) {
    try {
        const extension = vscode.extensions.getExtension('vscode.git');
        if (!extension) throw new Error("VS Code's Git extension isn't installed");
        const gitExtension = extension.isActive ? extension.exports : await extension.activate();
        if (!gitExtension.enabled) throw new Error('the git.enabled setting is off');
        const repository = gitExtension.getAPI(1).getRepository(uri);
        if (!repository) throw new Error('Source Control has no repository open there');
        await repository.status();
    } catch (e) {
        output.appendLine(`Can't refresh Source Control for ${tildify(uri.fsPath)}: ${e && e.message ? e.message : e}`);
    }
}

async function newBranchProblem(repo, value) {
    const v = value.trim();
    if (!v || v === repo.prefix) return repo.prefix ? `Type the rest of the name after ${repo.prefix}` : 'Type a branch name.';
    const existing = repo.items.find((i) => i.branch === v);
    if (existing && existing.openPath) {
        return `${v} is checked out in ${tildify(existing.openPath)}. Pick it from the branch list to open that worktree.`;
    }
    if (existing) {
        return { message: `${v} already exists, so the worktree will check it out.`, severity: vscode.InputBoxValidationSeverity.Info };
    }
    const check = await run('git', ['check-ref-format', '--branch', v], repo.main);
    return check.ok ? undefined : `${v} isn't a valid branch name.`;
}

async function askNewBranch(repo, prefill) {
    const value = await vscode.window.showInputBox({
        title: `New branch in ${repo.repo}`,
        prompt: 'Next, pick the branch it starts from.',
        value: prefill,
        valueSelection: [prefill.length, prefill.length],
        validateInput: (v) => newBranchProblem(repo, v),
    });
    return value && value.trim();
}

async function createWorktree() {
    const opened = await openRepo();
    if (!opened) return;
    const { repo } = opened;

    const picked = await pickBranch(repo);
    if (!picked) return;
    let branch = picked.branch;
    let from = null;
    if (picked.isNew) {
        branch = await askNewBranch(repo, picked.prefill);
        if (!branch) return;
        if (!repo.items.some((i) => i.branch === branch)) {
            const start = await vscode.window.showQuickPick(repo.starts, { title: `Start ${branch} from`, placeHolder: 'Pick a branch' });
            if (!start) return;
            from = start.from;
        }
    } else if (picked.openPath) {
        await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(picked.openPath), { forceNewWindow: true });
        return;
    }
    const fromArgs = from ? ['--from', from] : [];

    const current = await windowWorktree(opened.folder, repo);
    if (current && current.isParked) {
        const where = await vscode.window.showQuickPick([
            { label: "This window's worktree", description: `${tildify(current.path)}, parked`, here: true },
            { label: 'A new worktree folder', description: 'asks for its name next', here: false },
        ], { title: `Where should ${branch} go?` });
        if (!where) return;
        if (where.here) {
            const result = await runWt(['create', '--here', ...fromArgs, branch], current.path, `Switching to ${branch}…`);
            refreshGit(opened.folder.uri);
            if (result.ok) vscode.window.showInformationMessage(`Worktree: ${path.basename(current.path)} is now on ${branch}.`);
            return;
        }
    }

    const name = await vscode.window.showInputBox({
        title: `Worktree for ${branch}`,
        prompt: 'Folder name. Leave empty for the default.',
        placeHolder: `${repo.repo} (or _${repo.repo} when taken)`,
        validateInput: (v) => (v.includes('/') ? "The name can't contain '/'." : undefined),
    });
    if (name === undefined) return;

    const args = ['create', '--no-open', ...fromArgs, branch];
    if (name.trim()) args.push(name.trim());
    const result = await runWt(args, repo.main, `Creating worktree for ${branch}…`);
    if (!result.ok) return;
    const dest = result.stdout.trim().split('\n').pop();
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dest), { forceNewWindow: true });
}

function tildify(p) {
    const home = os.homedir();
    return p === home || p.startsWith(home + path.sep) ? '~' + p.slice(home.length) : p;
}

async function deleteWorktree() {
    const opened = await openRepo();
    if (!opened) return;
    const { folder, repo } = opened;

    const current = realpath(folder.uri.fsPath);
    const all = repo.worktrees.map((wt) => {
        const real = realpath(wt.path);
        const blocked = real === realpath(repo.main)
            ? 'main checkout: wt only deletes worktrees'
            : isConductor(real) ? 'Conductor workspace: archive it in Conductor' : null;
        return { ...wt, isCurrent: real === current, blocked };
    });
    const deletable = all.filter((wt) => !wt.blocked).sort((a, b) => b.isCurrent - a.isCurrent);
    const blocked = all.filter((wt) => wt.blocked);

    const describe = (wt) => [wt.branch || 'detached HEAD', wt.isCurrent ? 'this window' : null].filter(Boolean).join(' · ');
    const items = deletable.map((wt) => ({ label: tildify(wt.path), description: describe(wt), wt }));
    if (blocked.length) {
        items.push({ label: "Can't delete here", kind: vscode.QuickPickItemKind.Separator });
        for (const wt of blocked) items.push({ label: tildify(wt.path), description: describe(wt), detail: wt.blocked, wt });
    }

    const picked = await vscode.window.showQuickPick(items, {
        placeHolder: deletable.length
            ? `Delete which worktree of ${repo.repo}?`
            : `${repo.repo} has no worktrees that can be deleted here`,
        matchOnDescription: true,
    });
    if (!picked) return;
    const wt = picked.wt;
    if (wt.blocked) {
        vscode.window.showInformationMessage(`Worktree: ${tildify(wt.path)} is a ${wt.blocked}.`);
        return;
    }

    const dirty = ((await git(wt.path, 'status', '--porcelain')) || '').trim() !== '';
    const lines = [
        `Path: ${tildify(wt.path)}`,
        `Branch: ${wt.branch || 'detached HEAD'}`,
        '',
        dirty ? 'It has uncommitted or untracked changes, which will be lost.' : null,
        wt.branch ? 'The branch is deleted too if all of its commits are on origin, and kept otherwise.' : null,
        wt.isCurrent ? 'This window will close.' : null,
    ].filter((l) => l !== null);
    const action = dirty ? 'Delete Anyway' : 'Delete';
    const choice = await vscode.window.showWarningMessage(
        `Delete the worktree ${path.basename(wt.path)}?`, { modal: true, detail: lines.join('\n') }, action,
    );
    if (choice !== action) return;

    const args = ['rm', ...(dirty ? ['--force'] : []), wt.path];
    const result = await runWt(args, repo.main, `Deleting worktree ${tildify(wt.path)}…`);
    if (!result.ok) return;
    const summary = result.stderr.split('\n').filter((l) => l.startsWith('wt: ')).map((l) => tildify(l.slice(4))).join('\n');
    if (wt.isCurrent) {
        await vscode.window.showInformationMessage('Worktree deleted', { modal: true, detail: summary });
        await vscode.commands.executeCommand('workbench.action.closeWindow');
    } else {
        vscode.window.showInformationMessage(`Worktree: ${summary.replace(/\n/g, '; ')}`);
    }
}

async function parkWorktree() {
    const opened = await openRepo();
    if (!opened) return;
    const { folder, repo } = opened;

    const wt = await windowWorktree(folder, repo);
    if (!wt) {
        vscode.window.showErrorMessage(`Worktree: can't find the worktree that holds ${tildify(folder.uri.fsPath)}.`);
        return;
    }
    if (wt.isMain) {
        vscode.window.showInformationMessage("Worktree: this window is the main checkout, which wt doesn't park. Run Park from a worktree's window.");
        return;
    }
    if (wt.isConductor) {
        vscode.window.showInformationMessage('Worktree: this window is a Conductor workspace, whose branches Conductor manages.');
        return;
    }
    if (((await git(wt.path, 'status', '--porcelain')) || '').trim() !== '') {
        vscode.window.showErrorMessage(`Worktree: ${tildify(wt.path)} has uncommitted or untracked changes. Commit, stash, or discard them first.`);
        return;
    }

    const defaultStart = (repo.starts.find((i) => i.from === null) || { label: "origin's default branch" }).label;
    const lines = [
        `Path: ${tildify(wt.path)}`,
        `Branch: ${wt.branch || 'none (already parked)'}`,
        '',
        `It moves to the latest ${defaultStart} with no branch checked out, and Worktree: Create can then start the next branch here.`,
        wt.branch ? 'The branch is deleted if all of its commits are on origin, and kept otherwise.' : null,
    ].filter((l) => l !== null);
    const choice = await vscode.window.showWarningMessage(
        `Park the worktree ${path.basename(wt.path)}?`, { modal: true, detail: lines.join('\n') }, 'Park',
    );
    if (choice !== 'Park') return;

    const result = await runWt(['park', wt.path], repo.main, `Parking ${tildify(wt.path)}…`);
    refreshGit(folder.uri);
    if (!result.ok) return;
    const summary = result.stderr.split('\n').filter((l) => l.startsWith('wt: ')).map((l) => tildify(l.slice(4))).join('; ');
    vscode.window.showInformationMessage(`Worktree: ${summary}`);
}

async function listWorktrees() {
    const folders = vscode.workspace.workspaceFolders || [];
    const current = folders.length ? realpath(folders[0].uri.fsPath) : null;
    const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Listing worktrees…' },
        () => runWtCommand(['ls', '--all', '--tsv'], os.homedir()),
    );
    if (!result.ok) {
        output.appendLine('$ wt ls --all --tsv');
        output.append(result.stderr);
        const choice = await vscode.window.showErrorMessage(`Worktree: ${result.stderr.trim().split('\n').pop() || 'wt ls failed'}`, 'Show Output');
        if (choice) output.show();
        return;
    }

    const rows = result.stdout.split('\n').filter(Boolean).map((line) => {
        const [repo, wtPath, branch, kind, changes, unpushed, name] = line.split('\t');
        return { repo, path: wtPath, branch, kind, changes, unpushed, name, isCurrent: realpath(wtPath) === current };
    });
    if (rows.length === 0) {
        vscode.window.showInformationMessage('Worktree: no repo has worktrees besides its main checkout.');
        return;
    }
    const currentRepo = (rows.find((r) => r.isCurrent) || {}).repo;
    const repos = [...new Set(rows.map((r) => r.repo))].sort((a, b) => (b === currentRepo) - (a === currentRepo));

    const items = [];
    for (const repo of repos) {
        items.push({ label: repo, kind: vscode.QuickPickItemKind.Separator });
        for (const r of rows.filter((row) => row.repo === repo)) {
            const notes = [
                r.kind === 'main' ? 'main checkout' : null,
                r.kind === 'conductor' ? `Conductor: ${r.name}` : null,
                r.changes !== 'clean' ? r.changes : null,
                r.unpushed && r.unpushed !== '0' ? `${r.unpushed} unpushed` : null,
                r.isCurrent ? 'this window' : null,
            ].filter(Boolean);
            items.push({ label: tildify(r.path), description: r.branch, detail: notes.join(' · ') || undefined, row: r });
        }
    }

    const picked = await vscode.window.showQuickPick(items, {
        placeHolder: 'Open which worktree? (an open one comes to the front)',
        matchOnDescription: true,
        matchOnDetail: true,
    });
    if (!picked || picked.row.isCurrent) return;
    if (picked.row.changes === 'missing') {
        vscode.window.showErrorMessage(`Worktree: ${tildify(picked.row.path)} no longer exists. Run git worktree prune in ${picked.row.repo}.`);
        return;
    }
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(picked.row.path), { forceNewWindow: true });
}

const AGENTS_KEY = 'vscodeWorktree.agents';
const SEEN_KEY = 'vscodeWorktree.agentsSeenAt';
const STALE_MS = 7 * 24 * 60 * 60 * 1000;

function statusDir() {
    return process.env.AGENT_STATUS_DIR || path.join(os.homedir(), '.local', 'state', 'agent-status');
}

function isAlive(pid) {
    if (!pid) return true;
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return e.code === 'EPERM';
    }
}

function readStatuses(dir) {
    let names;
    try { names = fs.readdirSync(dir); } catch { return []; }
    const statuses = [];
    for (const name of names) {
        if (!name.endsWith('.json')) continue;
        const file = path.join(dir, name);
        try {
            const s = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (s && typeof s.cwd === 'string' && typeof s.since === 'number') statuses.push({ ...s, file });
        } catch {}
    }
    return statuses;
}

// The entries in the last 64 KB of a Claude Code transcript, oldest first.
function transcriptTail(transcript) {
    let fd;
    try {
        fd = fs.openSync(transcript, 'r');
        const size = fs.fstatSync(fd).size;
        const length = Math.min(size, 64 * 1024);
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, size - length);
        const entries = [];
        for (const line of buffer.toString('utf8').split('\n')) {
            try {
                const entry = JSON.parse(line);
                if (entry && typeof entry === 'object') entries.push(entry);
            } catch {}
        }
        return entries;
    } catch {
        return [];
    } finally {
        if (fd !== undefined) fs.closeSync(fd);
    }
}

// Claude Code runs no hook when the user interrupts a turn, but its transcript then ends with this marker.
function wasInterrupted(transcript, since) {
    const entries = transcriptTail(transcript);
    for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        if ((entry.type !== 'user' && entry.type !== 'assistant') || entry.isSidechain) continue;
        if (!(Date.parse(entry.timestamp) >= since)) return false;
        return entry.type === 'user' && JSON.stringify(entry.message?.content ?? '').includes('[Request interrupted by user');
    }
    return false;
}

// A background task that ends starts a turn, which rewrites the session's file. One the user stops while the session
// is idle starts none and runs no hook, but the transcript then queues its notification for the next prompt. Returns
// how many tasks have a notification queued since the turn ended.
function tasksEndedSince(transcript, since) {
    const tasks = new Set();
    for (const entry of transcriptTail(transcript)) {
        if (entry.type !== 'queue-operation' || entry.operation !== 'enqueue' || typeof entry.content !== 'string') continue;
        if (!(Date.parse(entry.timestamp) >= since)) continue;
        const task = /<task-notification>[\s\S]*?<task-id>([^<]*)<\/task-id>/.exec(entry.content);
        if (task) tasks.add(task[1]);
    }
    return tasks.size;
}

function agentsText(ready, running, sleeping, open) {
    return [ready ? `🔔${ready}` : '', running ? `⏳${running}` : '', sleeping ? `💤${sleeping}` : '', open ? `💬${open}` : '']
        .filter(Boolean).join(' ');
}

// Each Claude Code conversation is a webview tab. VS Code may report the extension's view type with a prefix.
function claudeTabs() {
    let count = 0;
    for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
            if (tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith('claudeVSCodePanel')) count++;
        }
    }
    return count;
}

// OpenCode's extension opens a terminal named opencode and types `opencode` into its shell, so the terminal stays
// open after OpenCode quits.
function isOpencodeTerminal(terminal) {
    return terminal.name === 'opencode';
}

// How many of the terminals have an opencode process under their shell, or undefined when ps fails.
async function terminalsRunningOpencode(terminals) {
    const shells = (await Promise.all(terminals.map((t) => Promise.resolve(t.processId).catch(() => undefined)))).filter(Boolean);
    if (!shells.length) return 0;
    const ps = await run('/bin/ps', ['-A', '-o', 'pid=,ppid=,comm=']);
    if (!ps.ok) return undefined;
    const children = new Map();
    const names = new Map();
    for (const line of ps.stdout.split('\n')) {
        const fields = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
        if (!fields) continue;
        const pid = Number(fields[1]);
        const parent = Number(fields[2]);
        names.set(pid, path.basename(fields[3].trim()));
        if (!children.has(parent)) children.set(parent, []);
        children.get(parent).push(pid);
    }
    const runsOpencode = (shell) => {
        const pending = [...(children.get(shell) || [])];
        while (pending.length) {
            const pid = pending.pop();
            if (names.get(pid) === 'opencode') return true;
            pending.push(...(children.get(pid) || []));
        }
        return false;
    };
    return shells.filter(runsOpencode).length;
}

function startAgentStatus(context) {
    const dir = statusDir();
    const realCwds = new Map();
    let seenAt = context.workspaceState.get(SEEN_KEY, 0);
    let shown;
    let timer;
    let opencodeRunning = 0;
    let checkingOpencode = false;

    const markSeen = () => {
        seenAt = Date.now();
        context.workspaceState.update(SEEN_KEY, seenAt);
    };
    const inWindow = (cwd, roots) => {
        if (!realCwds.has(cwd)) realCwds.set(cwd, realpath(cwd));
        const real = realCwds.get(cwd);
        return roots.some((root) => real === root || real.startsWith(root + path.sep));
    };

    const refresh = () => {
        timer = undefined;
        const roots = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => realpath(f.uri.fsPath));
        const focused = vscode.window.state.focused;
        const now = Date.now();
        let running = 0;
        let ready = 0;
        let sleeping = 0;
        let counted = 0;
        let newlySeen = false;
        for (const s of readStatuses(dir)) {
            if (!isAlive(s.pid) || now - s.since > STALE_MS) {
                fs.rm(s.file, { force: true }, () => {});
                continue;
            }
            if (!inWindow(s.cwd, roots)) continue;
            let shows = false;
            if (s.state === 'running') {
                if (!(s.agent === 'claude' && s.transcript && wasInterrupted(s.transcript, s.since))) {
                    running++;
                    shows = true;
                }
            } else if ((s.state === 'waiting' || s.state === 'done') && s.seen !== true && s.since > seenAt) {
                if (focused) {
                    newlySeen = true;
                } else {
                    ready++;
                    shows = true;
                }
            }
            if (s.state === 'done' && s.background > 0 && !(s.transcript && tasksEndedSince(s.transcript, s.since) >= s.background)) {
                sleeping++;
                shows = true;
            }
            if (shows) counted++;
        }
        if (newlySeen) markSeen();
        // Status files can't tell which window a session's tab is in, so the sessions the other symbols count are
        // taken off this window's open tabs and terminals.
        const open = Math.max(0, claudeTabs() + opencodeRunning - counted);
        const text = agentsText(ready, running, sleeping, open);
        if (text !== shown) {
            shown = text;
            vscode.commands.executeCommand('setContext', AGENTS_KEY, text);
        }
    };
    const schedule = () => {
        if (!timer) timer = setTimeout(refresh, 150);
    };
    const checkOpencode = async () => {
        if (checkingOpencode) return;
        checkingOpencode = true;
        try {
            const terminals = vscode.window.terminals.filter(isOpencodeTerminal);
            const count = terminals.length ? await terminalsRunningOpencode(terminals) : 0;
            if (count !== undefined && count !== opencodeRunning) {
                opencodeRunning = count;
                schedule();
            }
        } finally {
            checkingOpencode = false;
        }
    };
    const onTerminals = () => {
        checkOpencode();
        schedule();
    };

    vscode.commands.executeCommand('registerWindowTitleVariable', 'worktreeAgents', AGENTS_KEY).then(undefined, (e) => {
        output.appendLine(`Can't add \${worktreeAgents} to the window title: ${e && e.message ? e.message : e}`);
    });
    if (vscode.window.state.focused) markSeen();
    let watcher;
    try {
        fs.mkdirSync(dir, { recursive: true });
        watcher = fs.watch(dir, schedule);
        watcher.on('error', () => {});
    } catch (e) {
        output.appendLine(`Can't watch ${dir}, so agent status updates only every 10 seconds: ${e.message}`);
    }
    const interval = setInterval(onTerminals, 10 * 1000);
    context.subscriptions.push(
        vscode.window.onDidChangeWindowState((state) => {
            if (state.focused) markSeen();
            schedule();
        }),
        vscode.workspace.onDidChangeWorkspaceFolders(schedule),
        vscode.window.tabGroups.onDidChangeTabs(schedule),
        vscode.window.onDidOpenTerminal(onTerminals),
        vscode.window.onDidCloseTerminal(onTerminals),
        { dispose: () => { if (watcher) watcher.close(); clearInterval(interval); clearTimeout(timer); } },
    );
    onTerminals();
}

const TITLE = '${worktreeAgents}${separator}${rootPath}${separator}${activeRepositoryBranchName}';
const SETTINGS_ASKED_KEY = 'settingsAsked';

// Removing a profile's own value lets the default from package.json apply; the value is written out only when that
// default isn't in effect.
async function checkSettings(context, fromCommand) {
    await context.globalState.update(SETTINGS_ASKED_KEY, true);
    const config = vscode.workspace.getConfiguration();
    let asked = false;

    const title = config.inspect('window.title') || {};
    if (typeof title.globalValue === 'string' && !title.globalValue.includes('${worktreeAgents}')) {
        asked = true;
        const own = title.globalValue;
        const first = { title: 'Put Counts First' };
        const last = { title: 'Put Counts Last' };
        const replace = { title: "Use Worktree's Title" };
        const leave = { title: 'Leave It', isCloseAffordance: true };
        const choice = await vscode.window.showInformationMessage('Show agent session counts in the window title?', {
            modal: true,
            detail: [
                'Your window.title setting leaves out ${worktreeAgents}, which counts the Claude Code and OpenCode sessions working in a window:',
                own,
                '',
                "Worktree's title is:",
                TITLE,
                '',
                'Worktree: Check Settings asks again.',
            ].join('\n'),
        }, first, last, replace, leave);
        let value = null;
        if (choice === first) value = '${worktreeAgents}${separator}' + own;
        if (choice === last) value = own + '${separator}${worktreeAgents}';
        if (choice === replace) value = title.defaultValue === TITLE ? undefined : TITLE;
        if (value !== null) await config.update('window.title', value, vscode.ConfigurationTarget.Global);
    }

    const detect = config.inspect('git.detectWorktrees') || {};
    if (detect.globalValue === false) {
        asked = true;
        const turnOn = { title: 'Turn On' };
        const leave = { title: 'Leave It', isCloseAffordance: true };
        const choice = await vscode.window.showInformationMessage('List worktrees in Source Control?', {
            modal: true,
            detail: 'Your git.detectWorktrees setting is off, so Source Control shows only the open folder, not the repo\'s other worktrees.\n\nWorktree: Check Settings asks again.',
        }, turnOn, leave);
        if (choice === turnOn) {
            await config.update('git.detectWorktrees', detect.defaultValue === true ? undefined : true, vscode.ConfigurationTarget.Global);
        }
    }

    if (fromCommand && !asked) {
        vscode.window.showInformationMessage('Worktree: window.title includes ${worktreeAgents} and git.detectWorktrees is on, so there is nothing to change.');
    }
}

function activate(context) {
    output = vscode.window.createOutputChannel('Worktree');
    extensionPath = context.extensionPath;
    context.subscriptions.push(
        output,
        vscode.commands.registerCommand('vscodeWorktree.create', createWorktree),
        vscode.commands.registerCommand('vscodeWorktree.park', parkWorktree),
        vscode.commands.registerCommand('vscodeWorktree.delete', deleteWorktree),
        vscode.commands.registerCommand('vscodeWorktree.list', listWorktrees),
        vscode.commands.registerCommand('vscodeWorktree.checkSettings', () => checkSettings(context, true)),
    );
    startAgentStatus(context);
    if (!context.globalState.get(SETTINGS_ASKED_KEY)) {
        checkSettings(context, false).then(undefined, (e) => output.appendLine(`Can't check settings: ${e && e.message ? e.message : e}`));
    }
}

function deactivate() {}

module.exports = { activate, deactivate };
