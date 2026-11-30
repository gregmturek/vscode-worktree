// An OpenCode plugin that keeps one JSON file per top-level session in the agent-status folder, in the format the
// agent-status script describes, so the Worktree extension can count it into VS Code window titles. A session is
// running while busy or retrying, waiting while a permission request or a question form is open, and done when idle;
// seen turns true when OpenCode records a view of the session after it went idle. Subagent sessions get no file. A
// failure here never reaches a session.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DIR = process.env.AGENT_STATUS_DIR || join(homedir(), ".local", "state", "agent-status");

const STATES = {
  "session.execution.started": "running",
  "session.execution.succeeded": "done",
  "session.execution.failed": "done",
  "session.execution.interrupted": "done",
  "session.idle": "done",
  "permission.asked": "waiting",
  "permission.replied": "running",
  "form.created": "waiting",
  "form.replied": "running",
  "form.cancelled": "running",
};

const fileFor = (sessionID) => join(DIR, `opencode-${String(sessionID).replace(/[^A-Za-z0-9_-]/g, "")}.json`);

function write(sessionID, status) {
  const tmp = join(DIR, `.tmp.${process.pid}.${Math.random().toString(36).slice(2)}`);
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(tmp, JSON.stringify(status));
    renameSync(tmp, fileFor(sessionID));
  } catch {
    rmSync(tmp, { force: true });
  }
}

export default {
  id: "agent-status",
  async setup(ctx) {
    const here = ctx.location?.directory;
    const sessions = new Map(); // session ID -> { cwd, state, since, seen } as last written

    async function handle(event) {
      const data = event?.data ?? {};
      const sessionID = data.sessionID ?? data.form?.sessionID;
      if (!sessionID) return;
      // The service loads a copy of this plugin per folder, and only the copy for the session's folder writes its
      // file. Execution events carry no folder, so for those the session's own folder decides.
      if (here && event.location?.directory && event.location.directory !== here) return;

      if (event.type === "session.deleted" || event.type === "session.archived") {
        sessions.delete(sessionID);
        rmSync(fileFor(sessionID), { force: true });
        return;
      }
      let state;
      if (event.type === "session.status") state = data.status?.type === "idle" ? "done" : "running";
      else if (event.type === "session.viewed") state = sessions.get(sessionID)?.state;
      else state = STATES[event.type];
      if (!state) return;

      const info = await ctx.session.get({ sessionID });
      if (!info || info.parentID) return;
      if (here && info.location?.directory && info.location.directory !== here) return;
      const last = sessions.get(sessionID);
      const since = last?.state === state ? last.since : Date.now();
      const idle = info.time?.idle;
      const seen = state === "done" && typeof idle === "number" && (info.time?.viewed ?? 0) >= idle;
      const cwd = info.location?.directory ?? event.location?.directory ?? here;
      if (!cwd || (last && last.state === state && last.seen === seen && last.cwd === cwd)) return;
      sessions.set(sessionID, { cwd, state, since, seen });
      write(sessionID, { agent: "opencode", session: sessionID, cwd, state, since, pid: process.pid, seen });
    }

    (async () => {
      for await (const event of ctx.event.subscribe()) {
        try { await handle(event); } catch {}
      }
    })().catch(() => {});
  },
};
