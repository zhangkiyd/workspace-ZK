import { execFile, execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parse as parseToml } from "smol-toml";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), ccSwitchLocalApi()],
});

const require = createRequire(import.meta.url);
const { deleteCodexSessionFiles, deleteCodexSessionsFiles } = require("./scripts/codex-session-delete.cjs") as {
  deleteCodexSessionFiles: (sessionId: unknown) => {
    sessionId: string;
    deletedFiles: string[];
    removedIndexEntries: number;
  };
  deleteCodexSessionsFiles: (sessionIds: unknown[]) => {
    sessionIds: string[];
    deletedFiles: string[];
    removedIndexEntries: number;
  };
};
const { buildCodexSessionFirstUserTitleIndex, renameCodexSession } = require("./scripts/codex-session-title.cjs") as {
  buildCodexSessionFirstUserTitleIndex: () => Map<string, string>;
  renameCodexSession: (sessionId: unknown, threadName: unknown) => {
    sessionId: string;
    threadName: string;
    updatedIndexEntries: number;
  };
};
const { readCodexSessionSummaries } = require("./scripts/codex-session-scan.cjs") as {
  readCodexSessionSummaries: (limit?: number) => CodexSessionSummary[];
};
const { createCodexBookSessionBinding } = require("./scripts/codex-book-session-binding.cjs") as {
  createCodexBookSessionBinding: (input: {
    key: string;
    cwd: string;
    label: string;
    session: CodexSessionSummary;
  }) => CodexBookSessionBinding;
};
const { deleteSkillFiles } = require("./scripts/skill-delete.cjs") as {
  deleteSkillFiles: (input: {
    skillPath: string;
    format: SkillSummary["format"];
    rootPath: string;
    rootId: string;
  }) => {
    rootId: string;
    skillPath: string;
    deletedPath: string;
    format: SkillSummary["format"];
  };
};

type ProbeProfile = {
  id: string;
  name: string;
  appType: string;
  isCurrent: boolean;
  sourceKind: "cc-switch" | "codex-config" | "file";
  sourceFile: string;
  provider: string;
  endpoint: string;
  model: string;
  wireApi?: string;
  reasoningEffort?: string;
  disableResponseStorage?: boolean;
  requiresOpenAIAuth?: boolean;
  authSource?: string;
  authScheme?: "bearer" | "x-api-key";
  secret?: string;
  secretPreview: string;
  hasSecret: boolean;
};

type TestDiagnosis = {
  category:
    | "success"
    | "config"
    | "network"
    | "auth"
    | "model"
    | "protocol"
    | "rate_limit"
    | "server"
    | "unknown";
  label: string;
  description: string;
};

type ListedModel = {
  id: string;
  ownedBy?: string;
  created?: number;
};

type StoryDocSection = "overview" | "archive" | "publish" | "setting" | "outline" | "prose" | "tracking" | "benchmark" | "reference";

type StoryFileDoc = {
  path: string;
  title: string;
  section: StoryDocSection;
  summary: string;
  markdown: string;
  bytes: number;
  updatedAt: string;
  order: number;
};

type StoryFileBook = {
  id: string;
  title: string;
  rootPath: string;
  active: boolean;
  docs: StoryFileDoc[];
  stats: {
    docCount: number;
    outlineCount: number;
    detailOutlineCount: number;
    proseCount: number;
    archiveCount: number;
    settingCount: number;
    trackingCount: number;
    benchmarkCount: number;
    referenceCount: number;
  };
};

type StoryTerminalSession = {
  id: string;
  key: string;
  cwd: string;
  label: string;
  logFile: string;
  logs: string[];
  terminal?: TerminalHandle;
  running: boolean;
  createdAt: string;
};

type StoryTerminalRecord = {
  key: string;
  sessionId: string;
  cwd: string;
  label: string;
  logFile: string;
  running: boolean;
  createdAt: string;
  updatedAt: string;
  stoppedAt?: string;
};

type SkillRootSummary = {
  id: string;
  client: string;
  scope: string;
  path: string;
  exists: boolean;
  active: boolean;
  note: string;
  skillCount: number;
};

type SkillSummary = {
  name: string;
  folderName: string;
  description: string;
  rootId: string;
  rootPath: string;
  client: string;
  scope: string;
  path: string;
  relativePath: string;
  format: "SKILL.md-dir" | "*.skill.md";
  version?: string;
  mtime: string;
  bytes: number;
  duplicateCount: number;
  isDuplicate: boolean;
  active: boolean;
};

type CodexSessionSummary = {
  id: string;
  threadName: string;
  updatedAt: string;
  cwd?: string;
};

type CodexBookSessionBinding = {
  key: string;
  cwd: string;
  label: string;
  sessionId: string;
  threadName: string;
  updatedAt: string;
  sessionCwd?: string;
  boundAt: string;
};

type TerminalHandle = {
  write: (data: string) => void;
  kill: (signal?: NodeJS.Signals) => void;
  resize?: (cols: number, rows: number) => void;
  dispose?: () => void;
};

type ModelFetchAttempt = {
  url: string;
  ok: boolean;
  status?: number;
  elapsedMs: number;
  modelsCount: number;
  proxyUrl?: string;
  responsePreview?: string;
  error?: string;
  diagnosis: TestDiagnosis;
};

const CONFIG_EXTENSIONS = new Set([".json", ".yaml", ".yml", ".toml", ".conf", ".env", ".txt", ".db", ".sqlite"]);
const execFileAsync = promisify(execFile);
const CURL_STATUS_MARKER = "__CCSWITCH_HTTP_STATUS__:";
const STORY_ROOT_MARKERS = ["大纲", "设定", "追踪", "正文", "对标", "参考资料"];
const STORY_IGNORED_DIRS = new Set([
  ".agents",
  ".codex",
  ".git",
  ".local",
  ".superdesign",
  "dist",
  "node_modules",
  "scripts",
  "src",
]);
const SKILL_ROOT_CANDIDATES = [
  {
    id: "project-codex",
    client: "Codex",
    scope: "项目",
    path: path.join(process.cwd(), ".codex", "skills"),
    active: true,
    note: "当前项目的 Codex skills，优先服务这个小说工作区。",
  },
  {
    id: "global-codex",
    client: "Codex",
    scope: "全局",
    path: path.join(os.homedir(), ".codex", "skills"),
    active: true,
    note: "全局 Codex skills，所有 Codex 项目都能看到。",
  },
  {
    id: "global-codex-system",
    client: "Codex",
    scope: "系统",
    path: path.join(os.homedir(), ".codex", "skills", ".system"),
    active: true,
    note: "Codex 内置系统 skills，不建议手动修改。",
  },
  {
    id: "project-claude",
    client: "Claude",
    scope: "项目",
    path: path.join(process.cwd(), ".claude", "skills"),
    active: true,
    note: "Claude Code 项目 skills。Claude 与 Codex 不会自动同步，需要复制或迁移。",
  },
  {
    id: "global-claude",
    client: "Claude",
    scope: "全局",
    path: path.join(os.homedir(), ".claude", "skills"),
    active: true,
    note: "Claude Code 全局 skills。与 Codex 全局目录是不同位置。",
  },
];
const TERMINAL_SESSIONS = new Map<string, StoryTerminalSession>();
const TERMINAL_CLEANUP_TIMERS = new Map<string, ReturnType<typeof setTimeout>>();
const TERMINAL_SESSION_RETENTION_MS = 10 * 60 * 1000;
const TERMINAL_LOG_SNAPSHOT_LIMIT = 180_000;
const PYTHON_PTY_BRIDGE = String.raw`
import fcntl, os, pty, select, signal, struct, sys, termios

shell = sys.argv[1] if len(sys.argv) > 1 else "/bin/zsh"
default_cols = int(sys.argv[2]) if len(sys.argv) > 2 else 96
default_rows = int(sys.argv[3]) if len(sys.argv) > 3 else 26
cmd = [shell, "-l"]
pid, fd = pty.fork()

if pid == 0:
    os.execv(cmd[0], cmd)

def set_winsize(target_fd, rows, cols):
    try:
        fcntl.ioctl(target_fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    except OSError:
        pass

set_winsize(fd, default_rows, default_cols)

os.set_blocking(fd, False)
os.set_blocking(sys.stdin.fileno(), False)
control_buffer = b""
resize_prefix = b"__TERMINAL_RESIZE__:"
close_prefix = b"__TERMINAL_CLOSE__"

def close_child(sig=signal.SIGHUP):
    try:
        os.killpg(os.getpgid(pid), sig)
        return
    except OSError:
        pass
    try:
        os.kill(pid, sig)
    except OSError:
        pass

while True:
    try:
        ready, _, _ = select.select([fd, sys.stdin.fileno()], [], [])
    except OSError:
        break

    if fd in ready:
        try:
            data = os.read(fd, 4096)
        except OSError:
            break
        if not data:
            break
        os.write(sys.stdout.fileno(), data)
        sys.stdout.flush()

    if sys.stdin.fileno() in ready:
        try:
            data = os.read(sys.stdin.fileno(), 4096)
        except OSError:
            data = b""
        if not data:
            break
        if control_buffer or data.startswith(resize_prefix) or data.startswith(close_prefix):
            control_buffer += data
            while b"\n" in control_buffer:
                line, control_buffer = control_buffer.split(b"\n", 1)
                line = line.rstrip(b"\r")
                if line.startswith(resize_prefix):
                    try:
                        payload = line[len(resize_prefix):].decode("ascii", "ignore")
                        cols_text, rows_text = payload.split(":", 1)
                        cols = max(20, min(240, int(cols_text)))
                        rows = max(8, min(80, int(rows_text)))
                        set_winsize(fd, rows, cols)
                        os.kill(pid, signal.SIGWINCH)
                    except Exception:
                        pass
                elif line == close_prefix:
                    close_child(signal.SIGHUP)
                    sys.exit(0)
                elif line:
                    os.write(fd, line + b"\n")
                else:
                    os.write(fd, b"\n")
            continue
        os.write(fd, data)

close_child(signal.SIGHUP)
`;

function ccSwitchLocalApi(): Plugin {
  return {
    name: "local-cc-switch-api",
    configureServer(server) {
      server.middlewares.use("/api/cswitch/probe", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const configPath = normalizeInputPath(body.path);
          if (!configPath) {
            sendJson(res, 200, { profiles: [], candidates: findCandidateConfigDirs() });
            return;
          }

          const result = probeConfigDir(configPath);
          sendJson(res, 200, {
            ...result,
            profiles: result.profiles.map(stripSecret),
            candidates: findCandidateConfigDirs(),
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/cswitch/test", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const configPath = normalizeInputPath(body.path);
          if (!configPath) throw new Error("需要提供 CC Switch 配置目录。");
          const { profiles } = probeConfigDir(configPath);
          const profile =
            profiles.find((item) => item.id === body.profileId) ??
            profiles.find((item) => item.endpoint && item.secret);
          if (!profile) throw new Error("没有在配置目录里发现可测试的 endpoint/API key。");
          if (!profile.secret) throw new Error("选中的配置没有 API key/token。");
          if (!profile.endpoint) throw new Error("选中的配置没有 endpoint/url。");

          const result = await runProfileTest(profile, {
            model: typeof body.model === "string" ? body.model : "",
            prompt: typeof body.prompt === "string" ? body.prompt : "",
          });
          sendJson(res, 200, result);
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/cswitch/models", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const configPath = normalizeInputPath(body.path);
          if (!configPath) throw new Error("需要提供 CC Switch 配置目录。");
          const { profiles } = probeConfigDir(configPath);
          const profile =
            profiles.find((item) => item.id === body.profileId) ??
            profiles.find((item) => item.endpoint && item.secret);
          if (!profile) throw new Error("没有在配置目录里发现可获取模型的 endpoint/API key。");
          if (!profile.secret) throw new Error("选中的配置没有 API key/token。");
          if (!profile.endpoint) throw new Error("选中的配置没有 endpoint/url。");

          const result = await runModelListFetch(profile);
          sendJson(res, 200, result);
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/scan", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const rootPath = normalizeInputPath(body.path) || process.cwd();
          const result = scanStoryWorkspace(rootPath);
          sendJson(res, 200, result);
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/skills/scan", async (req, res) => {
        if (req.method !== "GET" && req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          sendJson(res, 200, scanSkillRoots());
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/skills/read", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const skillPath = normalizeInputPath(body.path);
          sendJson(res, 200, readSkillDetail(skillPath));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/skills/delete", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const skillPath = path.resolve(normalizeInputPath(body.path));
          const scanned = scanSkillRoots();
          const skill = scanned.skills.find((item) => path.resolve(item.path) === skillPath);
          if (!skill) throw new Error("只能删除当前扫描结果中的 skill。");
          const root = SKILL_ROOT_CANDIDATES.find((item) => item.id === skill.rootId);
          if (!root) throw new Error("没有找到 skill 的来源目录。");
          const deleted = deleteSkillFiles({
            skillPath: skill.path,
            format: skill.format,
            rootPath: root.path,
            rootId: root.id,
          });
          sendJson(res, 200, { deleted, ...scanSkillRoots() });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/codex/sessions", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const cwd = normalizeInputPath(body.cwd) || process.cwd();
          const label = String(body.label ?? "story").trim() || "story";
          const sessions = readCodexSessionSummaries();
          const filteredSessions = filterCodexSessionsForCwd(sessions, cwd);
          sendJson(res, 200, {
            sessions: filteredSessions,
            latestForCwd: filteredSessions[0] ?? null,
            binding: findCodexBookSessionBinding(cwd, label) ?? null,
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/codex/sessions/delete", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const sessionId = String(body.sessionId ?? "").trim();
          const sessionIds = Array.isArray(body.sessionIds) ? body.sessionIds : [];
          const deleted = sessionIds.length > 0 ? deleteCodexSessionsFiles(sessionIds) : deleteCodexSessionFiles(sessionId);
          sendJson(res, 200, {
            deleted,
            sessions: readCodexSessionSummaries(Number.POSITIVE_INFINITY),
            scannedAt: new Date().toISOString(),
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/codex/sessions/rename", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const renamed = renameCodexSession(body.sessionId, body.threadName);
          sendJson(res, 200, {
            renamed,
            sessions: readCodexSessionSummaries(Number.POSITIVE_INFINITY),
            scannedAt: new Date().toISOString(),
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/codex/sessions", async (req, res) => {
        if (req.method !== "GET" && req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          sendJson(res, 200, {
            sessions: readCodexSessionSummaries(Number.POSITIVE_INFINITY),
            scannedAt: new Date().toISOString(),
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/codex/bind", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const cwd = normalizeInputPath(body.cwd) || process.cwd();
          const label = String(body.label ?? "story").trim() || "story";
          const sessionId = String(body.sessionId ?? "").trim();
          if (!sessionId) throw new Error("需要提供 Codex session id。");
          const binding = upsertCodexBookSessionBinding(cwd, label, sessionId);
          const sessions = readCodexSessionSummaries();
          const filteredSessions = filterCodexSessionsForCwd(sessions, cwd);
          sendJson(res, 200, { binding, sessions: filteredSessions, latestForCwd: filteredSessions[0] ?? null });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/open", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const cwd = normalizeInputPath(body.cwd) || process.cwd();
          const command = String(body.command ?? "").trim() || `codex -C ${shellSingleQuote(cwd)}`;
          await openSystemTerminal(cwd, command);
          sendJson(res, 200, { ok: true, cwd, command });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/start", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const cwd = normalizeInputPath(body.cwd) || process.cwd();
          const label = String(body.label ?? "story-terminal").trim() || "story-terminal";
          const replaceExisting = body.replaceExisting !== false;
          const session = startStoryTerminalSession(cwd, label, { replaceExisting });
          sendJson(res, 200, terminalSessionPayload(session, 0));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/latest", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const cwd = normalizeInputPath(body.cwd) || process.cwd();
          const label = String(body.label ?? "story-terminal").trim() || "story-terminal";
          const record = findTerminalRecord(cwd, label);
          if (!record) {
            sendJson(res, 200, { record: null, sessionId: "", running: false, chunks: [], cursor: 0 });
            return;
          }

          const session = TERMINAL_SESSIONS.get(record.sessionId);
          if (session) {
            sendJson(res, 200, { record, ...terminalSessionPayload(session, Number(body.cursor ?? 0)) });
            return;
          }

          const chunks = readTerminalLogChunks(record.logFile);
          sendJson(res, 200, {
            record: { ...record, running: false },
            sessionId: record.sessionId,
            cwd: record.cwd,
            label: record.label,
            logFile: record.logFile,
            running: false,
            cursor: chunks.length,
            chunks,
            createdAt: record.createdAt,
          });
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/run", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const session = getTerminalSession(body.sessionId);
          const command = String(body.command ?? "").trim();
          if (!command) throw new Error("命令不能为空。");
          runStoryTerminalCommand(session, command);
          sendJson(res, 200, terminalSessionPayload(session, Number(body.cursor ?? 0)));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/input", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const session = getTerminalSession(body.sessionId);
          const data = String(body.data ?? "");
          if (!session.terminal) throw new Error("终端尚未启动。");
          session.terminal.write(data);
          if (body.quiet === true) {
            sendJson(res, 200, terminalSessionAckPayload(session));
            return;
          }
          sendJson(res, 200, terminalSessionPayload(session, Number(body.cursor ?? 0)));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/resize", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const session = getTerminalSession(body.sessionId);
          const cols = clampTerminalSize(Number(body.cols), 20, 240, 96);
          const rows = clampTerminalSize(Number(body.rows), 8, 80, 26);
          session.terminal?.resize(cols, rows);
          if (body.quiet === true) {
            sendJson(res, 200, terminalSessionAckPayload(session));
            return;
          }
          sendJson(res, 200, terminalSessionPayload(session, Number(body.cursor ?? 0)));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/logs", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const session = getTerminalSession(body.sessionId);
          sendJson(res, 200, terminalSessionPayload(session, Number(body.cursor ?? 0)));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });

      server.middlewares.use("/api/story/terminal/stop", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        try {
          const body = await readJsonBody(req);
          const session = getTerminalSession(body.sessionId);
          stopStoryTerminalSession(session, "stop requested");
          sendJson(res, 200, terminalSessionPayload(session, Number(body.cursor ?? 0)));
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
        }
      });
    },
  };
}

function readJsonBody(req: IncomingMessage) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 32_000) {
        reject(new Error("请求体过大。"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("请求体不是合法 JSON。"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function fetchTextWithSystemProxy(url: string, init: RequestInit) {
  const proxyUrl = getSystemProxyUrl(url);
  if (proxyUrl) return curlText(url, init, proxyUrl);

  const response = await fetch(url, init);
  return {
    ok: response.ok,
    status: response.status,
    text: await response.text(),
    proxyUrl,
  };
}

async function curlText(url: string, init: RequestInit, proxyUrl: string) {
  const method = String(init.method ?? "GET");
  const args = ["-sS", "--max-time", "12", "--proxy", proxyUrl, "-X", method];
  const headers = normalizeHeaders(init.headers);
  for (const [key, value] of Object.entries(headers)) {
    args.push("-H", `${key}: ${value}`);
  }
  if (init.body) args.push("--data-binary", String(init.body));
  args.push("-w", `\n${CURL_STATUS_MARKER}%{http_code}`, url);

  try {
    const { stdout } = await execFileAsync("curl", args, {
      encoding: "utf8",
      maxBuffer: 2_000_000,
      timeout: 15_000,
    });
    return parseCurlOutput(stdout, proxyUrl);
  } catch (error) {
    const output = typeof (error as { stdout?: unknown }).stdout === "string" ? (error as { stdout: string }).stdout : "";
    if (output.includes(CURL_STATUS_MARKER)) return parseCurlOutput(output, proxyUrl);
    const stderr = typeof (error as { stderr?: unknown }).stderr === "string" ? (error as { stderr: string }).stderr : "";
    const message = stderr.trim() || (error instanceof Error ? error.message : String(error));
    throw new Error(message);
  }
}

function parseCurlOutput(output: string, proxyUrl: string) {
  const markerIndex = output.lastIndexOf(CURL_STATUS_MARKER);
  if (markerIndex < 0) throw new Error("curl did not return HTTP status");
  const text = output.slice(0, markerIndex).replace(/\n$/, "");
  const status = Number(output.slice(markerIndex + CURL_STATUS_MARKER.length).trim());
  if (!Number.isFinite(status) || status === 0) throw new Error("curl returned HTTP 000");
  return {
    ok: status >= 200 && status < 300,
    status,
    text,
    proxyUrl,
  };
}

function normalizeHeaders(headers: RequestInit["headers"]) {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers.map(([key, value]) => [key, String(value)]));
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, String(value)]));
}

function getSystemProxyUrl(urlString: string) {
  let target: URL;
  try {
    target = new URL(urlString);
  } catch {
    return "";
  }
  if (isLocalAddress(target.hostname)) return "";

  let raw = "";
  try {
    raw = execFileSync("scutil", ["--proxy"], {
      encoding: "utf8",
      maxBuffer: 120_000,
      timeout: 1000,
    });
  } catch {
    return "";
  }

  const prefix = target.protocol === "https:" ? "HTTPS" : "HTTP";
  const enabled = getScutilProxyValue(raw, `${prefix}Enable`) === "1";
  const host = getScutilProxyValue(raw, `${prefix}Proxy`);
  const port = getScutilProxyValue(raw, `${prefix}Port`);
  if (!enabled || !host || !port) return "";
  return `http://${host}:${port}`;
}

function getScutilProxyValue(raw: string, key: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return raw.match(new RegExp(`${escapedKey}\\s+:\\s+([^\\n]+)`))?.[1]?.trim() ?? "";
}

function isLocalAddress(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local")
  );
}

function normalizeInputPath(input: unknown) {
  const raw = String(input ?? "").trim();
  if (!raw) return "";
  const expanded = raw.startsWith("~/") ? path.join(os.homedir(), raw.slice(2)) : raw;
  return path.resolve(expanded);
}

function startStoryTerminalSession(cwd: string, label: string, options: { replaceExisting?: boolean } = {}) {
  if (!existsSync(cwd)) throw new Error(`工作目录不存在：${cwd}`);
  if (!statSync(cwd).isDirectory()) throw new Error(`工作目录不是文件夹：${cwd}`);

  const key = getTerminalSessionKey(cwd, label);
  if (options.replaceExisting !== false) {
    const existingRecord = findTerminalRecordByKey(key);
    const existingSession = existingRecord ? TERMINAL_SESSIONS.get(existingRecord.sessionId) : undefined;
    if (existingSession?.running) stopStoryTerminalSession(existingSession, "replaced by new session");
  }

  const id = `${Date.now().toString(36)}-${hashPath(`${cwd}:${label}`)}`;
  const logDir = getTerminalStorageDir();
  mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `${safeFileName(label)}-${hashPath(cwd)}.log`);
  const session: StoryTerminalSession = {
    id,
    key,
    cwd,
    label,
    logFile,
    logs: [],
    running: true,
    createdAt: new Date().toISOString(),
  };
  TERMINAL_SESSIONS.set(id, session);
  upsertTerminalRecord(session, { running: true });
  appendTerminalLog(
    session,
    `[terminal] ${new Date().toLocaleString("zh-CN", { hour12: false })}\n[terminal] cwd: ${cwd}\n[terminal] log: ${logFile}\n`,
  );
  const terminal = createTerminalProcess(cwd, (data) => appendTerminalLog(session, data), ({ exitCode, signal }) => {
    appendTerminalLog(session, `\r\n[terminal] shell exited ${exitCode}${signal ? ` (${signal})` : ""}\r\n`);
    session.running = false;
    session.terminal = undefined;
    upsertTerminalRecord(session, { running: false, stoppedAt: new Date().toISOString() });
    scheduleTerminalSessionCleanup(session.id);
  });
  session.terminal = terminal;
  return session;
}

function stopStoryTerminalSession(session: StoryTerminalSession, reason: string) {
  const terminal = session.terminal;
  if (terminal && session.running) {
    appendTerminalLog(session, `\n[terminal] ${reason}\n`);
    terminal.dispose?.();
    if (terminal.kill) {
      const fallback = setTimeout(() => {
        try {
          terminal.kill("SIGTERM");
        } catch {
          // ignore
        }
      }, 800);
      fallback.unref?.();
    }
  }
  session.running = false;
  session.terminal = undefined;
  upsertTerminalRecord(session, { running: false, stoppedAt: new Date().toISOString() });
  scheduleTerminalSessionCleanup(session.id);
}

function scheduleTerminalSessionCleanup(sessionId: string) {
  const session = TERMINAL_SESSIONS.get(sessionId);
  if (!session) return;
  const existingTimer = TERMINAL_CLEANUP_TIMERS.get(sessionId);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    const current = TERMINAL_SESSIONS.get(sessionId);
    if (!current || current.running) return;
    TERMINAL_SESSIONS.delete(sessionId);
    TERMINAL_CLEANUP_TIMERS.delete(sessionId);
  }, TERMINAL_SESSION_RETENTION_MS);
  timer.unref?.();
  TERMINAL_CLEANUP_TIMERS.set(sessionId, timer);
}

function getTerminalSession(sessionId: unknown) {
  const id = String(sessionId ?? "");
  const session = TERMINAL_SESSIONS.get(id);
  if (!session) throw new Error("终端会话不存在或已随开发服务器重启失效。");
  return session;
}

function getTerminalStorageDir() {
  return path.join(process.cwd(), ".local", "story-terminal");
}

function getTerminalRecordsPath() {
  return path.join(getTerminalStorageDir(), "sessions.json");
}

function getTerminalSessionKey(cwd: string, label: string) {
  return hashPath(`${path.resolve(cwd)}:${label.trim() || "story-terminal"}`);
}

function findTerminalRecord(cwd: string, label: string) {
  return findTerminalRecordByKey(getTerminalSessionKey(cwd, label));
}

function findTerminalRecordByKey(key: string) {
  return readTerminalRecords().find((record) => record.key === key);
}

function upsertTerminalRecord(
  session: StoryTerminalSession,
  patch: Pick<StoryTerminalRecord, "running"> & Partial<StoryTerminalRecord>,
) {
  const records = readTerminalRecords().filter((record) => record.key !== session.key);
  const now = new Date().toISOString();
  const nextRecord: StoryTerminalRecord = {
    key: session.key,
    sessionId: session.id,
    cwd: session.cwd,
    label: session.label,
    logFile: session.logFile,
    running: patch.running,
    createdAt: session.createdAt,
    updatedAt: now,
    stoppedAt: patch.running ? undefined : patch.stoppedAt ?? now,
  };
  writeTerminalRecords([nextRecord, ...records].slice(0, 80));
}

function readTerminalRecords() {
  const recordsPath = getTerminalRecordsPath();
  if (!existsSync(recordsPath)) return [] as StoryTerminalRecord[];
  try {
    const raw = JSON.parse(readFileSync(recordsPath, "utf8")) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(isTerminalRecord).map((record) => ({
      ...record,
      running: Boolean(TERMINAL_SESSIONS.get(record.sessionId)?.running),
    }));
  } catch {
    return [];
  }
}

function writeTerminalRecords(records: StoryTerminalRecord[]) {
  mkdirSync(getTerminalStorageDir(), { recursive: true });
  writeFileSync(getTerminalRecordsPath(), `${JSON.stringify(records, null, 2)}\n`);
}

function isTerminalRecord(value: unknown): value is StoryTerminalRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.key === "string" &&
    typeof record.sessionId === "string" &&
    typeof record.cwd === "string" &&
    typeof record.label === "string" &&
    typeof record.logFile === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string"
  );
}

function readTerminalLogChunks(logFile: string) {
  if (!logFile || !existsSync(logFile)) return [] as string[];
  try {
    const raw = readFileSync(logFile, "utf8");
    const clipped =
      raw.length > TERMINAL_LOG_SNAPSHOT_LIMIT
        ? `...[日志过长，已显示最后 ${TERMINAL_LOG_SNAPSHOT_LIMIT} 个字符]\n${raw.slice(-TERMINAL_LOG_SNAPSHOT_LIMIT)}`
        : raw;
    return clipped ? [clipped] : [];
  } catch {
    return [];
  }
}

function getCodexBookSessionBindingsPath() {
  return path.join(getTerminalStorageDir(), "codex-book-sessions.json");
}

function getCodexBookSessionKey(cwd: string, _label: string) {
  return hashPath(normalizeComparablePath(cwd));
}

function getLegacyCodexBookSessionKey(cwd: string, label: string) {
  return hashPath(`${path.resolve(cwd)}:${label.trim() || "story"}`);
}

function findCodexBookSessionBinding(cwd: string, label: string) {
  const key = getCodexBookSessionKey(cwd, label);
  const legacyKey = getLegacyCodexBookSessionKey(cwd, label);
  const targetCwd = normalizeComparablePath(cwd);
  const records = readCodexBookSessionBindings();
  return (
    records.find((binding) => binding.key === key) ??
    records.find((binding) => binding.key === legacyKey) ??
    records.find((binding) => normalizeComparablePath(binding.cwd) === targetCwd)
  );
}

function upsertCodexBookSessionBinding(cwd: string, label: string, sessionId: string) {
  const key = getCodexBookSessionKey(cwd, label);
  const legacyKey = getLegacyCodexBookSessionKey(cwd, label);
  const session = readCodexSessionSummaries(Number.POSITIVE_INFINITY).find((item) => item.id === sessionId);
  if (!session) throw new Error(`没有找到 Codex session：${sessionId}`);
  const resolvedCwd = path.resolve(cwd);
  const records = readCodexBookSessionBindings().filter((binding) => {
    if (binding.key === key || binding.key === legacyKey) return false;
    return normalizeComparablePath(binding.cwd) !== normalizeComparablePath(resolvedCwd);
  });
  const binding = createCodexBookSessionBinding({
    key,
    cwd: resolvedCwd,
    label,
    session,
  });
  writeCodexBookSessionBindings([binding, ...records].slice(0, 120));
  return binding;
}

function filterCodexSessionsForCwd(sessions: CodexSessionSummary[], cwd: string) {
  const target = normalizeComparablePath(cwd);
  return sessions.filter((session) => session.cwd && normalizeComparablePath(session.cwd) === target);
}

function normalizeComparablePath(value: string) {
  return path.resolve(value).replace(/\/+$/, "");
}

function readCodexBookSessionBindings() {
  const recordsPath = getCodexBookSessionBindingsPath();
  if (!existsSync(recordsPath)) return [] as CodexBookSessionBinding[];
  try {
    const raw = JSON.parse(readFileSync(recordsPath, "utf8")) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(isCodexBookSessionBinding);
  } catch {
    return [];
  }
}

function writeCodexBookSessionBindings(records: CodexBookSessionBinding[]) {
  mkdirSync(getTerminalStorageDir(), { recursive: true });
  writeFileSync(getCodexBookSessionBindingsPath(), `${JSON.stringify(records, null, 2)}\n`);
}

function isCodexBookSessionBinding(value: unknown): value is CodexBookSessionBinding {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.key === "string" &&
    typeof record.cwd === "string" &&
    typeof record.label === "string" &&
    typeof record.sessionId === "string" &&
    typeof record.threadName === "string" &&
    typeof record.updatedAt === "string" &&
    (record.sessionCwd === undefined || typeof record.sessionCwd === "string") &&
    typeof record.boundAt === "string"
  );
}

async function openSystemTerminal(cwd: string, command: string) {
  if (!existsSync(cwd)) throw new Error(`工作目录不存在：${cwd}`);
  if (!statSync(cwd).isDirectory()) throw new Error(`工作目录不是文件夹：${cwd}`);

  if (os.platform() !== "darwin") {
    throw new Error("当前只实现了 macOS Terminal 弹出。");
  }

  const terminalCommand = `cd ${shellSingleQuote(cwd)}; ${command}`;
  const script = [
    'tell application "Terminal"',
    "activate",
    `do script ${appleScriptString(terminalCommand)}`,
    "end tell",
  ].join("\n");
  await execFileAsync("osascript", ["-e", script]);
}

function shellSingleQuote(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function appleScriptString(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function createTerminalProcess(
  cwd: string,
  onData: (data: string) => void,
  onExit: (event: { exitCode: number | null; signal?: number | string | null }) => void,
): TerminalHandle {
  onData("[terminal] python pty bridge active\r\n");
  return createPythonPtyBridge(cwd, onData, onExit);
}

function createPythonPtyBridge(
  cwd: string,
  onData: (data: string) => void,
  onExit: (event: { exitCode: number | null; signal?: string | null }) => void,
): TerminalHandle {
  const child = spawnPythonPty(cwd);
  child.stdout.on("data", (chunk) => onData(String(chunk)));
  child.stderr.on("data", (chunk) => onData(String(chunk)));
  child.on("error", (error) => onData(`[terminal] python pty failed: ${error.message}\r\n`));
  child.on("close", (exitCode, signal) => onExit({ exitCode, signal }));
  return {
    write: (data) => child.stdin.write(data),
    resize: (cols, rows) => {
      if (!Number.isFinite(cols) || !Number.isFinite(rows)) return;
      child.stdin.write(`__TERMINAL_RESIZE__:${Math.floor(cols)}:${Math.floor(rows)}\n`);
    },
    kill: (signal) => child.kill(signal),
    dispose: () => {
      try {
        child.stdin.write("__TERMINAL_CLOSE__\n");
      } catch {
        // ignore
      }
      try {
        child.stdin.end();
      } catch {
        // ignore
      }
      const fallback = setTimeout(() => {
        if (!child.killed) child.kill("SIGTERM");
      }, 800);
      fallback.unref?.();
    },
  };
}

function spawnPythonPty(cwd: string): ChildProcessWithoutNullStreams {
  const args = ["-c", PYTHON_PTY_BRIDGE, resolveShellPath(), "96", "26"];
  const env = {
    ...process.env,
    TERM: "xterm-256color",
    FORCE_COLOR: "1",
    COLUMNS: "96",
    LINES: "26",
  };
  try {
    return spawn("python3", args, { cwd, env });
  } catch {
    return spawn("python", args, { cwd, env });
  }
}

function runStoryTerminalCommand(session: StoryTerminalSession, command: string) {
  if (!session.terminal || !session.running) throw new Error("终端没有运行。");
  session.terminal.write(`${command}\r`);
}

function appendTerminalLog(session: StoryTerminalSession, chunk: string) {
  session.logs.push(chunk);
  if (session.logs.length > 2000) session.logs.splice(0, session.logs.length - 2000);
  appendFileSync(session.logFile, chunk);
}

function terminalSessionPayload(session: StoryTerminalSession, cursor: number) {
  const safeCursor = Number.isFinite(cursor) && cursor >= 0 ? Math.floor(cursor) : 0;
  return {
    record: findTerminalRecordByKey(session.key),
    sessionId: session.id,
    cwd: session.cwd,
    label: session.label,
    logFile: session.logFile,
    running: session.running,
    cursor: session.logs.length,
    chunks: session.logs.slice(safeCursor),
    createdAt: session.createdAt,
  };
}

function terminalSessionAckPayload(session: StoryTerminalSession) {
  return {
    sessionId: session.id,
    cwd: session.cwd,
    label: session.label,
    logFile: session.logFile,
    running: session.running,
    cursor: session.logs.length,
    chunks: [],
    createdAt: session.createdAt,
  };
}

function safeFileName(value: string) {
  return value.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "story";
}

function resolveShellPath() {
  const shell = process.env.SHELL;
  if (shell && existsSync(shell)) return shell;
  if (existsSync("/bin/zsh")) return "/bin/zsh";
  if (existsSync("/bin/bash")) return "/bin/bash";
  return "sh";
}

function clampTerminalSize(value: number, min: number, max: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function scanStoryWorkspace(rootPath: string) {
  if (!existsSync(rootPath)) throw new Error(`路径不存在：${rootPath}`);
  const stat = statSync(rootPath);
  if (!stat.isDirectory()) throw new Error(`需要提供目录：${rootPath}`);

  const activeBook = readActiveBook(rootPath);
  const bookRoots = findStoryBookRoots(rootPath);
  const books = bookRoots.map((bookRoot) => buildStoryFileBook(rootPath, bookRoot, activeBook));
  return {
    rootPath,
    activeBook,
    books,
    scannedAt: new Date().toISOString(),
  };
}

function readActiveBook(rootPath: string) {
  const activeBookPath = path.join(rootPath, ".active-book");
  if (!existsSync(activeBookPath)) return "";
  try {
    return readFileSync(activeBookPath, "utf8").trim();
  } catch {
    return "";
  }
}

function findStoryBookRoots(rootPath: string) {
  const roots: string[] = [];

  const walk = (dir: string, depth: number) => {
    if (depth > 3) return;
    if (isStoryBookRoot(dir)) {
      roots.push(dir);
      return;
    }

    for (const entry of safeReadDir(dir)) {
      if (!entry.isDirectory()) continue;
      if (shouldSkipStoryDir(entry.name)) continue;
      walk(path.join(dir, entry.name), depth + 1);
    }
  };

  walk(rootPath, 0);
  return roots.sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function isStoryBookRoot(dir: string) {
  const markerCount = STORY_ROOT_MARKERS.filter((marker) => {
    const markerPath = path.join(dir, marker);
    return existsSync(markerPath) && statSync(markerPath).isDirectory();
  }).length;
  return markerCount >= 2 || (markerCount >= 1 && existsSync(path.join(dir, "大纲", "大纲.md")));
}

function shouldSkipStoryDir(name: string) {
  return STORY_IGNORED_DIRS.has(name) || (name.startsWith(".") && name !== ".active-book");
}

function safeReadDir(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function buildStoryFileBook(workspaceRoot: string, bookRoot: string, activeBook: string): StoryFileBook {
  const docs = collectStoryMarkdownDocs(bookRoot);
  const relativeRoot = path.relative(workspaceRoot, bookRoot) || path.basename(bookRoot);
  const active = Boolean(activeBook) && normalizeStoryRelPath(activeBook) === normalizeStoryRelPath(relativeRoot);
  return {
    id: `story-file:${hashPath(bookRoot)}`,
    title: path.basename(bookRoot),
    rootPath: bookRoot,
    active,
    docs,
    stats: {
      docCount: docs.length,
      outlineCount: docs.filter((doc) => doc.section === "outline").length,
      detailOutlineCount: docs.filter((doc) => /(^|\/)细纲[_/]|细纲_第/.test(doc.path)).length,
      proseCount: docs.filter((doc) => doc.section === "prose").length,
      archiveCount: docs.filter((doc) => doc.section === "archive").length,
      settingCount: docs.filter((doc) => doc.section === "setting").length,
      trackingCount: docs.filter((doc) => doc.section === "tracking").length,
      benchmarkCount: docs.filter((doc) => doc.section === "benchmark").length,
      referenceCount: docs.filter((doc) => doc.section === "reference").length,
    },
  };
}

function collectStoryMarkdownDocs(bookRoot: string) {
  const docs: StoryFileDoc[] = [];

  const walk = (dir: string, depth: number) => {
    if (depth > 8 || docs.length >= 600) return;
    for (const entry of safeReadDir(dir)) {
      if (entry.isDirectory()) {
        if (shouldSkipStoryDir(entry.name)) continue;
        walk(path.join(dir, entry.name), depth + 1);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const filePath = path.join(dir, entry.name);
      const relativePath = normalizeStoryRelPath(path.relative(bookRoot, filePath));
      const stat = statSync(filePath);
      const markdown = readStoryMarkdown(filePath);
      docs.push({
        path: relativePath,
        title: storyDocTitle(relativePath, markdown),
        section: storyDocSection(relativePath),
        summary: storyDocSummary(markdown),
        markdown,
        bytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        order: storyDocOrder(relativePath),
      });
    }
  };

  walk(bookRoot, 0);
  return docs.sort((a, b) => a.order - b.order || a.path.localeCompare(b.path, "zh-CN", { numeric: true }));
}

function readStoryMarkdown(filePath: string) {
  const content = readFileSync(filePath, "utf8");
  return content.length > 240_000 ? `${content.slice(0, 240_000)}\n\n<!-- 文件较大，预览已截断 -->` : content;
}

function storyDocSection(relativePath: string): StoryDocSection {
  const first = relativePath.split("/")[0];
  if (relativePath === "设定/发布信息.md") return "publish";
  if (isStoryArchiveDoc(relativePath)) return "archive";
  if (first === "设定") return "setting";
  if (first === "大纲") return "outline";
  if (first === "正文") return "prose";
  if (first === "追踪") return "tracking";
  if (first === "对标") return "benchmark";
  if (first === "参考资料") return "reference";
  return "overview";
}

function isStoryArchiveDoc(relativePath: string) {
  return (
    relativePath === "设定/题材定位.md" ||
    relativePath === "设定/关系.md" ||
    relativePath === "设定/写作规范.md" ||
    relativePath === "设定/文风.md"
  );
}

function storyDocTitle(relativePath: string, markdown: string) {
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (heading) return heading;
  return path.basename(relativePath, ".md").replace(/_/g, " ");
}

function storyDocSummary(markdown: string) {
  const lines = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !line.startsWith("---") && !line.startsWith("|"));
  return (lines[0] ?? "Markdown 文件").replace(/^[-*>]\s*/, "").slice(0, 120);
}

function storyDocOrder(relativePath: string) {
  const sectionWeight: Record<StoryDocSection, number> = {
    overview: 0,
    archive: 10_000,
    publish: 15_000,
    setting: 20_000,
    outline: 30_000,
    prose: 40_000,
    tracking: 50_000,
    benchmark: 60_000,
    reference: 70_000,
  };
  const section = storyDocSection(relativePath);
  const chapterNumber = extractChapterNumber(relativePath);
  const kindWeight = /大纲\/大纲\.md$/.test(relativePath)
    ? 0
    : /卷纲/.test(relativePath)
      ? 1000
      : /细纲/.test(relativePath)
        ? 2000
        : 5000;
  return sectionWeight[section] + kindWeight + chapterNumber;
}

function scanSkillRoots() {
  const skills = SKILL_ROOT_CANDIDATES.flatMap((candidate) => collectSkillsFromRoot(candidate));
  const duplicateCounts = skills.reduce((counts, skill) => {
    const key = skill.name.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  const enrichedSkills = skills
    .map((skill) => {
      const duplicateCount = duplicateCounts.get(skill.name.toLowerCase()) ?? 1;
      return {
        ...skill,
        duplicateCount,
        isDuplicate: duplicateCount > 1,
      };
    })
    .sort((a, b) => {
      const rootOrder =
        SKILL_ROOT_CANDIDATES.findIndex((candidate) => candidate.id === a.rootId) -
        SKILL_ROOT_CANDIDATES.findIndex((candidate) => candidate.id === b.rootId);
      return rootOrder || a.name.localeCompare(b.name, "zh-CN");
    });
  const roots = SKILL_ROOT_CANDIDATES.map((candidate) => ({
    id: candidate.id,
    client: candidate.client,
    scope: candidate.scope,
    path: candidate.path,
    exists: existsSync(candidate.path) && statSync(candidate.path).isDirectory(),
    active: candidate.active,
    note: candidate.note,
    skillCount: enrichedSkills.filter((skill) => skill.rootId === candidate.id).length,
  }));

  return {
    roots,
    skills: enrichedSkills,
    stats: {
      rootCount: roots.length,
      existingRootCount: roots.filter((root) => root.exists).length,
      activeRootCount: roots.filter((root) => root.exists && root.active).length,
      skillCount: enrichedSkills.length,
      duplicateGroupCount: [...duplicateCounts.values()].filter((count) => count > 1).length,
      duplicateSkillCount: enrichedSkills.filter((skill) => skill.isDuplicate).length,
    },
    scannedAt: new Date().toISOString(),
  };
}

function readSkillDetail(skillPath: string) {
  if (!skillPath) throw new Error("需要提供 skill 文件路径。");
  const resolvedPath = path.resolve(skillPath);
  const scanned = scanSkillRoots();
  const skill = scanned.skills.find((item) => path.resolve(item.path) === resolvedPath);
  if (!skill) throw new Error("只能读取已扫描到的 skill 文件。");
  return {
    skill,
    markdown: readFileSync(skill.path, "utf8"),
    scannedAt: scanned.scannedAt,
  };
}

function collectSkillsFromRoot(candidate: (typeof SKILL_ROOT_CANDIDATES)[number]) {
  if (!existsSync(candidate.path) || !statSync(candidate.path).isDirectory()) return [];
  const skills: SkillSummary[] = [];

  const addSkillDir = (skillPath: string, folderName: string) => {
    const stat = statSync(skillPath);
    const markdown = readFileSync(skillPath, "utf8");
    const meta = parseSkillFrontmatter(markdown);
    const name = meta.name || folderName;
    skills.push({
      name,
      folderName,
      description: meta.description || storyDocSummary(markdown),
      version: meta.version,
      rootId: candidate.id,
      rootPath: candidate.path,
      client: candidate.client,
      scope: candidate.scope,
      path: skillPath,
      relativePath: normalizeStoryRelPath(path.relative(candidate.path, skillPath)),
      format: "SKILL.md-dir",
      mtime: stat.mtime.toISOString(),
      bytes: stat.size,
      duplicateCount: 1,
      isDuplicate: false,
      active: candidate.active,
    });
  };

  const addClaudeStyleSkill = (skillPath: string) => {
    const stat = statSync(skillPath);
    const markdown = readFileSync(skillPath, "utf8");
    const meta = parseSkillFrontmatter(markdown);
    const name = meta.name || path.basename(skillPath).replace(/\.skill\.md$/, "");
    skills.push({
      name,
      folderName: path.basename(skillPath).replace(/\.skill\.md$/, ""),
      description: meta.description || storyDocSummary(markdown),
      version: meta.version,
      rootId: candidate.id,
      rootPath: candidate.path,
      client: candidate.client,
      scope: candidate.scope,
      path: skillPath,
      relativePath: normalizeStoryRelPath(path.relative(candidate.path, skillPath)),
      format: "*.skill.md",
      mtime: stat.mtime.toISOString(),
      bytes: stat.size,
      duplicateCount: 1,
      isDuplicate: false,
      active: candidate.active,
    });
  };

  const walk = (dir: string, depth: number) => {
    if (depth > 4) return;
    for (const entry of safeReadDir(dir)) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (candidate.id === "global-codex" && entry.name === ".system") continue;
        if (entry.name === ".git" || entry.name === "node_modules") continue;
        const skillPath = path.join(entryPath, "SKILL.md");
        if (existsSync(skillPath)) {
          addSkillDir(skillPath, entry.name);
          continue;
        }
        walk(entryPath, depth + 1);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith(".skill.md")) continue;
      addClaudeStyleSkill(entryPath);
    }
  };

  walk(candidate.path, 0);

  return skills;
}

function parseSkillFrontmatter(markdown: string) {
  if (!markdown.startsWith("---")) return {};
  const end = markdown.indexOf("\n---", 3);
  if (end < 0) return {};
  const frontmatter = markdown.slice(3, end);
  return {
    name: readYamlString(frontmatter, "name"),
    description: readYamlString(frontmatter, "description"),
    version: readYamlString(frontmatter, "version"),
  };
}

function readYamlString(frontmatter: string, key: string) {
  const match = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  if (!match) return "";
  return match[1]
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

function extractChapterNumber(value: string) {
  const match = value.match(/第\s*([0-9一二三四五六七八九十百千万两〇零]+)\s*章/);
  if (!match) return 0;
  const raw = match[1];
  if (/^\d+$/.test(raw)) return Number(raw);
  return chineseNumberToInt(raw);
}

function chineseNumberToInt(raw: string) {
  const digits: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (raw === "十") return 10;
  const simple = [...raw].every((char) => char in digits);
  if (simple) return [...raw].reduce((value, char) => value * 10 + digits[char], 0);
  const tenParts = raw.split("十");
  if (tenParts.length === 2) {
    const tens = tenParts[0] ? digits[tenParts[0]] ?? 0 : 1;
    const ones = tenParts[1] ? digits[tenParts[1]] ?? 0 : 0;
    return tens * 10 + ones;
  }
  return 0;
}

function normalizeStoryRelPath(value: string) {
  return value.replace(/\\/g, "/").replace(/^\.?\//, "");
}

function hashPath(value: string) {
  let hash = 5381;
  for (const char of value) hash = (hash * 33) ^ char.charCodeAt(0);
  return (hash >>> 0).toString(36);
}

function probeConfigDir(configPath: string) {
  if (!existsSync(configPath)) throw new Error(`路径不存在：${configPath}`);
  const stat = statSync(configPath);
  const files = stat.isDirectory() ? collectConfigFiles(configPath) : [configPath];
  const profiles = mergeCodexConfigProfile(files.flatMap((file) => parseConfigFile(file)));
  return {
    root: configPath,
    files: files.map((file) => path.relative(configPath, file) || path.basename(file)),
    profiles,
  };
}

async function runProfileTest(profile: ProbeProfile, options: { model?: string; prompt?: string } = {}) {
  const request = buildTestRequest(profile, options);
  if (!request) {
    return {
      ok: false,
      profile: revealSecret(profile),
      diagnosis: diagnoseResponse({ error: "配置缺少 wire_api/base_url/model，无法构造测试请求。" }),
    };
  }

  const startedAt = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const result = await fetchTextWithSystemProxy(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body ? JSON.stringify(request.body) : undefined,
      signal: controller.signal,
    });
    const elapsedMs = Math.round(performance.now() - startedAt);
    const responseText = result.text;
    const assistantText = extractAssistantText(responseText);
    return {
      ok: result.ok,
      status: result.status,
      elapsedMs,
      profile: revealSecret(profile),
      testUrl: request.url,
      proxyUrl: result.proxyUrl,
      request: sanitizeRequest(request),
      assistantText,
      responsePreview: responseText.slice(0, 1600),
      diagnosis: diagnoseResponse({ status: result.status, ok: result.ok, responseText }),
    };
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      elapsedMs,
      error: message,
      profile: revealSecret(profile),
      testUrl: request.url,
      proxyUrl: getSystemProxyUrl(request.url),
      request: sanitizeRequest(request),
      diagnosis: diagnoseResponse({ error: message }),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runModelListFetch(profile: ProbeProfile) {
  const requests = buildModelsRequests(profile);
  if (requests.length === 0) {
    return {
      ok: false,
      profile: revealSecret(profile),
      diagnosis: diagnoseResponse({ error: "配置缺少 base_url 或 API key，无法获取模型列表。" }),
    };
  }

  const startedAt = performance.now();
  const attempts: ModelFetchAttempt[] = [];

  for (const request of requests) {
    const attemptStartedAt = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);

    try {
      const result = await fetchTextWithSystemProxy(request.url, {
        method: request.method,
        headers: request.headers,
        signal: controller.signal,
      });
      const responseText = result.text;
      const parsed = parseJsonResponse(responseText);
      let models: ListedModel[] = [];
      let parseError = "";
      if ("value" in parsed) {
        models = extractModelList(parsed.value);
      } else {
        parseError = parsed.error;
      }
      const ok = result.ok && models.length > 0;
      const diagnosis = diagnoseModelListResponse({
        status: result.status,
        ok,
        responseOk: result.ok,
        responseText,
        modelsCount: models.length,
        parseError,
      });
      const attempt: ModelFetchAttempt = {
        url: request.url,
        ok,
        status: result.status,
        elapsedMs: Math.round(performance.now() - attemptStartedAt),
        modelsCount: models.length,
        proxyUrl: result.proxyUrl,
        responsePreview: responseText.slice(0, 800),
        diagnosis,
      };
      attempts.push(attempt);

      if (ok) {
        return {
          ok,
          status: result.status,
          elapsedMs: Math.round(performance.now() - startedAt),
          profile: revealSecret(profile),
          modelsUrl: request.url,
          proxyUrl: result.proxyUrl,
          request: sanitizeRequest(request),
          attempts,
          models,
          responsePreview: responseText.slice(0, 1600),
          parseError,
          diagnosis,
        };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      attempts.push({
        url: request.url,
        ok: false,
        elapsedMs: Math.round(performance.now() - attemptStartedAt),
        modelsCount: 0,
        proxyUrl: getSystemProxyUrl(request.url),
        error: message,
        diagnosis: diagnoseResponse({ error: message }),
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  const lastAttempt = attempts[attempts.length - 1];
  return {
    ok: false,
    status: lastAttempt?.status,
    elapsedMs: Math.round(performance.now() - startedAt),
    error: lastAttempt?.error,
    profile: revealSecret(profile),
    modelsUrl: lastAttempt?.url ?? requests[0].url,
    proxyUrl: getSystemProxyUrl(lastAttempt?.url ?? requests[0].url),
    request: sanitizeRequest(requests[0]),
    attempts,
    models: [],
    responsePreview: lastAttempt?.responsePreview ?? "",
    diagnosis: summarizeModelFetchAttempts(attempts),
  };
}

function buildTestRequest(profile: ProbeProfile, options: { model?: string; prompt?: string } = {}) {
  const wireApi = normalizeWireApi(profile.wireApi, profile.appType);
  const model = options.model?.trim() || profile.model;
  const prompt = options.prompt?.trim() || "Who are you?";
  const hasModel = Boolean(model && model !== "未声明");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...buildAuthHeaders(profile),
  };

  if (wireApi === "anthropic_messages") {
    if (!hasModel) return null;
    return {
      method: "POST",
      url: joinApiPath(profile.endpoint, "/v1/messages"),
      headers: {
        ...headers,
        "anthropic-version": "2023-06-01",
      },
      wireApi,
      body: {
        model,
        max_tokens: 256,
        messages: [{ role: "user", content: prompt }],
      },
    };
  }

  if (wireApi === "responses") {
    if (!hasModel) return null;
    const body: Record<string, unknown> = {
      model,
      input: prompt,
      max_output_tokens: 256,
    };
    if (profile.reasoningEffort) body.reasoning = { effort: profile.reasoningEffort };
    if (profile.disableResponseStorage) body.store = false;
    return {
      method: "POST",
      url: joinApiPath(profile.endpoint, "/responses"),
      headers,
      wireApi,
      body,
    };
  }

  if (wireApi === "chat_completions") {
    if (!hasModel) return null;
    return {
      method: "POST",
      url: joinApiPath(profile.endpoint, "/chat/completions"),
      headers,
      wireApi,
      body: {
        model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 256,
      },
    };
  }

  return {
    method: "GET",
    url: normalizeModelsUrl(profile.endpoint),
    headers: buildAuthHeaders(profile),
    wireApi: "models_probe",
    body: null,
  };
}

function buildModelsRequests(profile: ProbeProfile) {
  if (!profile.endpoint || !profile.secret) return [];
  const urls = buildModelUrlCandidates(profile.endpoint);
  return urls.map((url) => ({
    method: "GET",
    url,
    headers: buildAuthHeaders(profile),
    wireApi: "models",
    body: null,
  }));
}

function buildAuthHeaders(profile: ProbeProfile) {
  if (!profile.secret) return {};
  if (profile.authScheme === "x-api-key") return { "x-api-key": profile.secret };
  return { Authorization: `Bearer ${profile.secret}` };
}

function sanitizeRequest(
  request: ReturnType<typeof buildTestRequest> | ReturnType<typeof buildModelsRequests>[number],
) {
  if (!request) return null;
  return {
    method: request.method,
    url: request.url,
    wireApi: request.wireApi,
    body: request.body ?? null,
  };
}

function buildModelUrlCandidates(endpoint: string) {
  const candidates: string[] = [];
  try {
    const url = new URL(endpoint);
    candidates.push(normalizeModelsUrl(endpoint));
    candidates.push(joinApiPath(endpoint, "/models"));
    candidates.push(new URL("/v1/models", url.origin).toString());
    candidates.push(new URL("/models", url.origin).toString());
  } catch {
    return [];
  }
  return [...new Set(candidates)];
}

function summarizeModelFetchAttempts(attempts: ModelFetchAttempt[]): TestDiagnosis {
  if (attempts.length === 0) {
    return { category: "config", label: "无可用模型端点", description: "没有生成可请求的模型列表端点。" };
  }
  const htmlBlock = attempts.find((attempt) => attempt.diagnosis.label === "网关或网页拦截");
  if (htmlBlock) return htmlBlock.diagnosis;
  const httpAttempt = attempts.find((attempt) => attempt.status);
  if (httpAttempt) return httpAttempt.diagnosis;
  return attempts[attempts.length - 1].diagnosis;
}

function diagnoseModelListResponse({
  status,
  ok,
  responseOk,
  responseText,
  modelsCount,
  parseError,
}: {
  status?: number;
  ok: boolean;
  responseOk: boolean;
  responseText: string;
  modelsCount: number;
  parseError: string;
}): TestDiagnosis {
  if (ok) {
    return {
      category: "success",
      label: `获取到 ${modelsCount} 个模型`,
      description: "当前 API 地址和密钥可以访问模型列表接口。",
    };
  }
  if (responseOk && parseError) {
    return {
      category: "protocol",
      label: "模型列表不是 JSON",
      description: "服务端返回了 2xx，但响应体不是 OpenAI 兼容的 JSON 模型列表。",
    };
  }
  if (responseOk && modelsCount === 0) {
    return {
      category: "protocol",
      label: "模型列表格式未识别",
      description: "服务端返回了 JSON，但没有发现 data/models 数组里的模型 ID。",
    };
  }
  return diagnoseResponse({ status, ok: responseOk, responseText });
}

function parseJsonResponse(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function extractModelList(value: unknown): ListedModel[] {
  const candidates = findModelArrays(value);
  const models = candidates.flatMap((items) => items.map(normalizeModelItem).filter(Boolean) as ListedModel[]);
  const seen = new Set<string>();
  return models.filter((model) => {
    if (seen.has(model.id)) return false;
    seen.add(model.id);
    return true;
  });
}

function findModelArrays(value: unknown): unknown[][] {
  if (Array.isArray(value)) return [value];
  if (!value || typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  const directArrays = ["data", "models"].flatMap((key) => (Array.isArray(object[key]) ? [object[key] as unknown[]] : []));
  if (directArrays.length > 0) return directArrays;
  return Object.values(object).flatMap(findModelArrays);
}

function normalizeModelItem(item: unknown): ListedModel | null {
  if (typeof item === "string") return item.trim() ? { id: item.trim() } : null;
  if (!item || typeof item !== "object") return null;
  const object = item as Record<string, unknown>;
  const id = getFirstString(object, ["id", "name", "model", "model_id"]);
  if (!id) return null;
  const ownedBy = getFirstString(object, ["owned_by", "ownedBy", "owner", "provider"]);
  const created = typeof object.created === "number" ? object.created : undefined;
  return { id, ownedBy, created };
}

function getFirstString(object: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function extractAssistantText(raw: string) {
  const parsed = parseJsonResponse(raw);
  if (!("value" in parsed)) return "";
  return extractTextFromValue(parsed.value).trim();
}

function extractTextFromValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractTextFromValue).filter(Boolean).join("\n");
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;

  const direct = getFirstString(object, ["output_text", "text", "content"]);
  if (direct) return direct;

  const chatChoice = getPath(object, ["choices", 0, "message", "content"]);
  if (typeof chatChoice === "string") return chatChoice;

  const responseOutput = getPath(object, ["output"]);
  const responseText = extractTextFromValue(responseOutput);
  if (responseText) return responseText;

  const anthropicContent = getPath(object, ["content"]);
  const anthropicText = extractTextFromValue(anthropicContent);
  if (anthropicText) return anthropicText;

  return "";
}

function getPath(value: unknown, pathParts: Array<string | number>): unknown {
  return pathParts.reduce<unknown>((current, part) => {
    if (Array.isArray(current) && typeof part === "number") return current[part];
    if (current && typeof current === "object" && typeof part === "string") {
      return (current as Record<string, unknown>)[part];
    }
    return undefined;
  }, value);
}

function diagnoseResponse({
  status,
  ok,
  responseText = "",
  error = "",
}: {
  status?: number;
  ok?: boolean;
  responseText?: string;
  error?: string;
}): TestDiagnosis {
  const text = `${responseText}\n${error}`.toLowerCase();
  if (ok) {
    return { category: "success", label: "模型调用成功", description: "网络、鉴权、协议和模型都通过了最小请求。" };
  }
  if (/配置缺少|配置不完整|missing.*(model|url|endpoint|wire)|缺少.*(model|url|endpoint|协议)/i.test(text)) {
    return { category: "config", label: "配置不完整", description: "缺少 URL、密钥、模型或协议字段，无法完成模型调用测试。" };
  }
  if (/abort|timeout|timed out/.test(text)) {
    return { category: "network", label: "网络超时", description: "请求没有在限定时间内返回，优先检查网络、代理或服务端可达性。" };
  }
  if (/fetch failed|econnrefused|enotfound|eai_again|network|failed to fetch|socket|certificate|tls|http 000/i.test(text)) {
    return { category: "network", label: "网络或代理问题", description: "请求没有拿到 HTTP 响应，通常是域名、代理、TLS、端口或服务不可达。" };
  }
  if (
    status &&
    [403, 503, 520, 521, 522, 523, 525, 526].includes(status) &&
    /<!doctype html|<html[\s>]|cloudflare|captcha|waf|access denied|attention required/i.test(text)
  ) {
    return {
      category: "server",
      label: "网关或网页拦截",
      description: "请求到达了入口服务，但返回的是网页/WAF 页面而不是模型 API JSON，优先检查 base_url、域名防护、代理和服务端路由。",
    };
  }
  if (status === 401 || status === 403 || /unauthorized|forbidden|invalid api key|invalid token|authentication|auth/i.test(text)) {
    return { category: "auth", label: "鉴权失败", description: "服务端收到了请求，但拒绝了密钥或登录凭证。" };
  }
  if (status === 404 || /not found|unknown endpoint|route/i.test(text)) {
    return { category: "protocol", label: "URL 或协议不匹配", description: "服务端可达，但测试路径或 wire_api 可能和该服务不匹配。" };
  }
  if (status === 400 || status === 422 || /model|unsupported|invalid request|schema|parameter/i.test(text)) {
    return { category: "model", label: "模型或请求格式问题", description: "网络和鉴权大概率已通过，失败点更可能是模型名、请求体或协议字段。" };
  }
  if (status === 429 || /rate limit|quota|too many/i.test(text)) {
    return { category: "rate_limit", label: "额度或限流", description: "服务端可达且鉴权可能有效，但当前账号或服务被限流。" };
  }
  if (status && status >= 500) {
    return { category: "server", label: "服务端错误", description: "请求到达服务端，但服务端返回 5xx，通常不是本地配置格式问题。" };
  }
  if (error) {
    return { category: "unknown", label: "未知错误", description: "测试失败，但错误不符合常见分类，请看错误原文。" };
  }
  return { category: "config", label: "配置不完整", description: "缺少 URL、密钥、模型或协议字段，无法完成模型调用测试。" };
}

function collectConfigFiles(root: string, depth = 0, acc: string[] = []) {
  if (depth > 4 || acc.length > 120) return acc;
  const entries = readdirSync(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".env") continue;
    if (["node_modules", "Cache", "Caches", "backups", "logs"].includes(entry.name)) continue;
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      collectConfigFiles(fullPath, depth + 1, acc);
      continue;
    }
    if (CONFIG_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) acc.push(fullPath);
  }
  return acc;
}

function parseConfigFile(file: string): ProbeProfile[] {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".db" || ext === ".sqlite") return collectSqliteProfiles(file);
  const raw = readFileSync(file, "utf8").slice(0, 700_000);
  if (ext === ".json") {
    try {
      return collectJsonProfiles(JSON.parse(raw), file);
    } catch {
      return collectTextProfiles(raw, file);
    }
  }
  return collectTextProfiles(raw, file);
}

function collectSqliteProfiles(file: string): ProbeProfile[] {
  try {
    const query = `
      SELECT
        p.id,
        p.app_type,
        p.name,
        p.settings_config,
        p.website_url,
        p.provider_type,
        p.is_current,
        e.url
      FROM providers p
      LEFT JOIN provider_endpoints e
        ON e.provider_id = p.id AND e.app_type = p.app_type
      ORDER BY p.app_type, p.is_current DESC, p.sort_index ASC
    `;
    const raw = execFileSync("sqlite3", ["-json", file, query], {
      encoding: "utf8",
      maxBuffer: 2_000_000,
      timeout: 5000,
    });
    const rows = JSON.parse(raw || "[]") as Array<Record<string, unknown>>;
    return rows.map((row) => {
      const settings = parseJsonObject(String(row.settings_config ?? "{}"));
      const embeddedCodexConfig = parseEmbeddedCodexConfig(settings);
      const appType = String(row.app_type ?? "external");
      const providerSettings = parseProviderRuntimeSettings(settings, appType);
      const endpoint =
        embeddedCodexConfig.endpoint ||
        providerSettings.endpoint ||
        String(row.url ?? "").trim() ||
        findDeepStringValue(settings, /base[_-]?url|baseURL|api[_-]?base|endpoint|apiEndpoint|url/i);
      const secret =
        providerSettings.secret ||
        findDeepStringValue(settings, /api[_-]?key|apikey|auth[_-]?token|access[_-]?token|token|secret/i);
      const model =
        embeddedCodexConfig.model ||
        providerSettings.model ||
        findDeepStringValue(settings, /model|defaultModel|modelName/i) ||
        "未声明";
      const provider = String(row.provider_type ?? "").trim() || appType;
      return makeProfile({
        file,
        name: String(row.name ?? row.id),
        appType,
        isCurrent: Number(row.is_current ?? 0) === 1,
        sourceKind: "cc-switch",
        provider,
        endpoint,
        model,
        wireApi: embeddedCodexConfig.wireApi,
        reasoningEffort: embeddedCodexConfig.reasoningEffort,
        disableResponseStorage: embeddedCodexConfig.disableResponseStorage,
        requiresOpenAIAuth: embeddedCodexConfig.requiresOpenAIAuth,
        authSource: embeddedCodexConfig.authSource || providerSettings.authSource,
        authScheme: providerSettings.authScheme as ProbeProfile["authScheme"],
        secret,
        trail: `sqlite.providers.${String(row.id ?? "unknown")}.${String(row.app_type ?? "app")}`,
      });
    });
  } catch {
    return [];
  }
}

function parseProviderRuntimeSettings(settings: Record<string, unknown>, appType: string) {
  const env = getTomlObject(settings, "env");
  if (!env) {
    return {
      endpoint: "",
      model: "",
      secret: "",
      authSource: "",
      authScheme: undefined as ProbeProfile["authScheme"],
    };
  }

  if (appType === "claude" || appType === "claude-desktop") {
    const authToken = getTomlString(env, "ANTHROPIC_AUTH_TOKEN");
    const apiKey = getTomlString(env, "ANTHROPIC_API_KEY");
    return {
      endpoint: getTomlString(env, "ANTHROPIC_BASE_URL"),
      model:
        getTomlString(env, "ANTHROPIC_DEFAULT_HAIKU_MODEL") ||
        getTomlString(env, "ANTHROPIC_MODEL") ||
        getTomlString(env, "ANTHROPIC_DEFAULT_SONNET_MODEL") ||
        getTomlString(env, "ANTHROPIC_DEFAULT_OPUS_MODEL"),
      secret: authToken || apiKey,
      authSource: authToken ? "ANTHROPIC_AUTH_TOKEN" : apiKey ? "ANTHROPIC_API_KEY" : "",
      authScheme: authToken ? "bearer" : apiKey ? "x-api-key" : undefined,
    };
  }

  return {
    endpoint: "",
    model: "",
    secret: "",
    authSource: "",
    authScheme: undefined as ProbeProfile["authScheme"],
  };
}

function parseEmbeddedCodexConfig(settings: Record<string, unknown>) {
  const rawConfig = typeof settings.config === "string" ? settings.config : "";
  if (!rawConfig.trim()) {
    return {
      endpoint: "",
      model: "",
      wireApi: "",
      reasoningEffort: "",
      disableResponseStorage: false,
      requiresOpenAIAuth: false,
      authSource: "",
    };
  }

  try {
    const parsed = parseToml(rawConfig) as Record<string, unknown>;
    const providerId = getTomlString(parsed, "model_provider") || "custom";
    const providers = getTomlObject(parsed, "model_providers");
    const providerConfig = getTomlObject(providers, providerId);
    return {
      endpoint: getTomlString(providerConfig, "base_url"),
      model: getTomlString(parsed, "model"),
      wireApi: getTomlString(providerConfig, "wire_api"),
      reasoningEffort: getTomlString(parsed, "model_reasoning_effort"),
      disableResponseStorage: getTomlBoolean(parsed, "disable_response_storage"),
      requiresOpenAIAuth: getTomlBoolean(providerConfig, "requires_openai_auth"),
      authSource: "CC Switch providers.settings_config.config",
    };
  } catch {
    return {
      endpoint: "",
      model: "",
      wireApi: "",
      reasoningEffort: "",
      disableResponseStorage: false,
      requiresOpenAIAuth: false,
      authSource: "CC Switch config parse error",
    };
  }
}

function mergeCodexConfigProfile(profiles: ProbeProfile[]) {
  const codexProfile = collectCodexConfigProfile();
  if (!codexProfile) return profiles;
  const withoutDuplicate = profiles.filter((profile) => profile.id !== codexProfile.id);
  return [codexProfile, ...withoutDuplicate];
}

function collectCodexConfigProfile(): ProbeProfile | null {
  const configFile = path.join(os.homedir(), ".codex", "config.toml");
  if (!existsSync(configFile)) return null;
  try {
    const parsed = parseToml(readFileSync(configFile, "utf8")) as Record<string, unknown>;
    const providerId = getTomlString(parsed, "model_provider") || "default";
    const providers = getTomlObject(parsed, "model_providers");
    const providerConfig = getTomlObject(providers, providerId);
    if (!providerConfig) return null;

    const auth = readCodexAuthSecret();
    const endpoint = getTomlString(providerConfig, "base_url");
    const wireApi = getTomlString(providerConfig, "wire_api") || "responses";
    const model = getTomlString(parsed, "model") || "未声明";
    const reasoningEffort = getTomlString(parsed, "model_reasoning_effort");
    const requiresOpenAIAuth = getTomlBoolean(providerConfig, "requires_openai_auth");
    const disableResponseStorage = getTomlBoolean(parsed, "disable_response_storage");

    return makeProfile({
      file: configFile,
      name: `Codex config · ${providerId}`,
      appType: "codex",
      isCurrent: true,
      sourceKind: "codex-config",
      provider: providerId,
      endpoint,
      model,
      wireApi,
      reasoningEffort,
      disableResponseStorage,
      requiresOpenAIAuth,
      authSource: auth.source,
      authScheme: "bearer",
      secret: auth.secret,
      trail: `codex.config.${providerId}`,
    });
  } catch {
    return null;
  }
}

function readCodexAuthSecret() {
  const authFile = path.join(os.homedir(), ".codex", "auth.json");
  const envKey = process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY;
  if (envKey) return { secret: envKey, source: "environment" };
  if (!existsSync(authFile)) return { secret: "", source: "not_found" };
  try {
    const auth = JSON.parse(readFileSync(authFile, "utf8")) as Record<string, unknown>;
    const directKey = typeof auth.OPENAI_API_KEY === "string" ? auth.OPENAI_API_KEY : "";
    if (directKey) return { secret: directKey, source: "~/.codex/auth.json:OPENAI_API_KEY" };
    const tokens = getTomlObject(auth, "tokens");
    const accessToken = getTomlString(tokens, "access_token");
    if (accessToken) return { secret: accessToken, source: "~/.codex/auth.json:tokens.access_token" };
  } catch {
    return { secret: "", source: "auth_parse_error" };
  }
  return { secret: "", source: "missing" };
}

function getTomlObject(object: unknown, key: string): Record<string, unknown> | null {
  if (!object || typeof object !== "object") return null;
  const value = (object as Record<string, unknown>)[key];
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function getTomlString(object: unknown, key: string) {
  if (!object || typeof object !== "object") return "";
  const value = (object as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

function getTomlBoolean(object: unknown, key: string) {
  if (!object || typeof object !== "object") return false;
  return Boolean((object as Record<string, unknown>)[key]);
}

function collectJsonProfiles(value: unknown, file: string, trail: string[] = []): ProbeProfile[] {
  if (!value || typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  const found = buildProfile(object, file, trail.join("."));
  const nested = Object.entries(object).flatMap(([key, nestedValue]) =>
    collectJsonProfiles(nestedValue, file, [...trail, key]),
  );
  return found ? [found, ...nested] : nested;
}

function buildProfile(object: Record<string, unknown>, file: string, trail: string) {
  const secret = findStringValue(object, /api[_-]?key|apikey|auth[_-]?token|access[_-]?token|token|secret/i);
  const endpoint = findStringValue(object, /base[_-]?url|baseURL|api[_-]?base|endpoint|apiEndpoint|url/i);
  if (!secret && !endpoint) return null;
  const provider = findStringValue(object, /provider|vendor|service|type/i) || "CC Switch";
  const name = findStringValue(object, /^name$|profile|title|label/i) || trail || path.basename(file);
  const model = findStringValue(object, /model|defaultModel|modelName/i) || "未声明";
  return makeProfile({
    file,
    name,
    appType: "external",
    isCurrent: false,
    sourceKind: "file",
    provider,
    endpoint,
    model,
    secret,
    trail,
  });
}

function collectTextProfiles(raw: string, file: string): ProbeProfile[] {
  const secret = matchConfigValue(raw, /(?:api[_-]?key|apikey|auth[_-]?token|access[_-]?token|token|secret)\s*[:=]\s*["']?([^"'\n#]+)/i);
  const endpoint = matchConfigValue(raw, /(?:base[_-]?url|baseURL|api[_-]?base|endpoint|apiEndpoint|url)\s*[:=]\s*["']?([^"'\n#]+)/i);
  if (!secret && !endpoint) return [];
  const provider = matchConfigValue(raw, /(?:provider|vendor|service|type)\s*[:=]\s*["']?([^"'\n#]+)/i) || "CC Switch";
  const model = matchConfigValue(raw, /(?:model|defaultModel|modelName)\s*[:=]\s*["']?([^"'\n#]+)/i) || "未声明";
  return [
    makeProfile({
      file,
      name: path.basename(file),
      appType: "external",
      isCurrent: false,
      sourceKind: "file",
      provider,
      endpoint,
      model,
      secret,
      trail: "text",
    }),
  ];
}

function makeProfile({
  file,
  name,
  appType,
  isCurrent,
  sourceKind,
  provider,
  endpoint,
  model,
  wireApi,
  reasoningEffort,
  disableResponseStorage,
  requiresOpenAIAuth,
  authSource,
  authScheme,
  secret,
  trail,
}: {
  file: string;
  name: string;
  appType: string;
  isCurrent: boolean;
  sourceKind: ProbeProfile["sourceKind"];
  provider: string;
  endpoint?: string;
  model: string;
  wireApi?: string;
  reasoningEffort?: string;
  disableResponseStorage?: boolean;
  requiresOpenAIAuth?: boolean;
  authSource?: string;
  authScheme?: ProbeProfile["authScheme"];
  secret?: string;
  trail: string;
}): ProbeProfile {
  const id = Buffer.from(`${file}:${trail}:${name}`).toString("base64url");
  return {
    id,
    name,
    appType,
    isCurrent,
    sourceKind,
    sourceFile: file,
    provider,
    endpoint: endpoint ?? "",
    model,
    wireApi,
    reasoningEffort,
    disableResponseStorage,
    requiresOpenAIAuth,
    authSource,
    authScheme,
    secret,
    secretPreview: secret ? maskSecret(secret) : "未发现",
    hasSecret: Boolean(secret),
  };
}

function findStringValue(object: Record<string, unknown>, pattern: RegExp) {
  const entry = Object.entries(object).find(([key, value]) => pattern.test(key) && typeof value === "string");
  return entry ? String(entry[1]).trim() : "";
}

function findDeepStringValue(value: unknown, pattern: RegExp): string {
  if (!value || typeof value !== "object") return "";
  for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
    if (pattern.test(key) && typeof nestedValue === "string" && nestedValue.trim()) return nestedValue.trim();
    const nestedResult = findDeepStringValue(nestedValue, pattern);
    if (nestedResult) return nestedResult;
  }
  return "";
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function matchConfigValue(raw: string, pattern: RegExp) {
  return raw.match(pattern)?.[1]?.trim().replace(/,$/, "") ?? "";
}

function maskSecret(secret: string) {
  if (secret.length <= 8) return "********";
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

function stripSecret(profile: ProbeProfile) {
  const { secret: _secret, ...safeProfile } = profile;
  return safeProfile;
}

function revealSecret(profile: ProbeProfile) {
  return profile;
}

function normalizeWireApi(wireApi: string | undefined, appType: string) {
  const value = (wireApi || "").toLowerCase().replace(/[- ]/g, "_");
  if (["anthropic", "anthropic_messages", "claude_messages"].includes(value)) return "anthropic_messages";
  if (value === "responses") return "responses";
  if (["chat", "chat_completions", "openai_chat"].includes(value)) return "chat_completions";
  if (appType === "claude" || appType === "claude-desktop") return "anthropic_messages";
  if (appType === "codex") return "responses";
  return "models_probe";
}

function joinApiPath(baseUrl: string, suffix: string) {
  const url = new URL(baseUrl);
  const basePath = url.pathname.replace(/\/+$/, "");
  const suffixPath = suffix.replace(/^\/+/, "");
  if (basePath.endsWith(`/${suffixPath}`)) return url.toString();
  url.pathname = `${basePath}/${suffixPath}`.replace(/\/+/g, "/");
  return url.toString();
}

function normalizeModelsUrl(endpoint: string) {
  const url = new URL(endpoint);
  const pathname = url.pathname.replace(/\/+$/, "");
  if (/\/models$/.test(pathname)) return url.toString();
  if (/\/v\d+$/.test(pathname)) {
    url.pathname = `${pathname}/models`;
    return url.toString();
  }
  url.pathname = `${pathname || "/v1"}/models`.replace(/\/+/g, "/");
  return url.toString();
}

function findCandidateConfigDirs() {
  const roots = [
    path.join(os.homedir(), "Library", "Application Support"),
    path.join(os.homedir(), ".config"),
    os.homedir(),
  ];
  const candidates = new Set<string>();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true }).slice(0, 500)) {
      if (!entry.isDirectory()) continue;
      if (/c[-_ ]?c.*switch|c[-_ ]?switch|ccswitch|switch|claude/i.test(entry.name)) {
        candidates.add(path.join(root, entry.name));
      }
    }
  }
  return [...candidates].slice(0, 12);
}
