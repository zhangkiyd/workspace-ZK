const { existsSync, readFileSync, readdirSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DEFAULT_TITLE_MAX_LENGTH = 36;

function readCodexSessionSummaries(limit = 80, options = {}) {
  const codexHome = path.resolve(options.codexHome || path.join(os.homedir(), ".codex"));
  const indexPath = path.join(codexHome, "session_index.jsonl");
  const indexedById = readSessionIndex(indexPath);
  const fileById = readSessionFileIndex(path.join(codexHome, "sessions"), options);
  const allIds = new Set([...indexedById.keys(), ...fileById.keys()]);
  const sessions = [];

  for (const id of allIds) {
    const indexed = indexedById.get(id);
    const file = fileById.get(id);
    const customThreadName = indexed?.customThreadName === true;
    const threadName = customThreadName
      ? indexed.threadName
      : file?.firstUserTitle || indexed?.threadName || "未命名 Codex 会话";
    sessions.push({
      id,
      threadName,
      updatedAt: latestTimestamp(indexed?.updatedAt, file?.updatedAt),
      cwd: file?.cwd,
    });
  }

  sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return Number.isFinite(limit) && limit > 0 ? sessions.slice(0, limit) : sessions;
}

function readSessionIndex(indexPath) {
  const result = new Map();
  if (!existsSync(indexPath)) return result;
  for (const line of readFileSync(indexPath, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const raw = JSON.parse(line);
      const id = typeof raw.id === "string" ? raw.id : "";
      if (!id) continue;
      const updatedAt = typeof raw.updated_at === "string" ? raw.updated_at : "";
      const existing = result.get(id);
      if (existing && existing.updatedAt >= updatedAt) continue;
      result.set(id, {
        id,
        threadName: typeof raw.thread_name === "string" ? raw.thread_name : "",
        customThreadName: raw.codex_console_custom_thread_name === true,
        updatedAt,
      });
    } catch {
      // Skip malformed index lines.
    }
  }
  return result;
}

function readSessionFileIndex(sessionsRoot, options = {}) {
  const result = new Map();
  const maxTitleLength = Number.isFinite(options.maxTitleLength)
    ? Number(options.maxTitleLength)
    : DEFAULT_TITLE_MAX_LENGTH;
  for (const filePath of findCodexSessionFiles(sessionsRoot)) {
    const summary = readSessionFileSummary(filePath, maxTitleLength);
    if (!summary?.id) continue;
    const existing = result.get(summary.id);
    if (existing && existing.updatedAt >= summary.updatedAt) continue;
    result.set(summary.id, summary);
  }
  return result;
}

function readSessionFileSummary(filePath, maxTitleLength = DEFAULT_TITLE_MAX_LENGTH) {
  try {
    const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
    let id = "";
    let cwd = "";
    let updatedAt = "";
    let firstUserTitle = "";

    for (const line of lines) {
      if (!line.trim()) continue;
      let raw;
      try {
        raw = JSON.parse(line);
      } catch {
        continue;
      }
      const timestamp = typeof raw.timestamp === "string" ? raw.timestamp : "";
      if (timestamp && timestamp > updatedAt) updatedAt = timestamp;
      if (!id) id = extractSessionId(raw) || "";
      if (!cwd) cwd = extractSessionCwd(raw) || "";
      if (!firstUserTitle && isUserMessage(raw)) {
        const text = normalizeTitleText(extractMessageText(raw));
        if (text && !isIgnoredUserTitleSource(text)) firstUserTitle = truncateTitle(text, maxTitleLength);
      }
    }

    return id ? { id, cwd, updatedAt, firstUserTitle, path: filePath } : null;
  } catch {
    return null;
  }
}

function findCodexSessionFiles(root) {
  const files = [];
  if (!existsSync(root)) return files;

  const walk = (dir, depth) => {
    if (depth > 8) return;
    for (const entry of safeReadDir(dir)) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath, depth + 1);
        continue;
      }
      if (entry.isFile() && entry.name.endsWith(".jsonl")) files.push(entryPath);
    }
  };

  walk(root, 0);
  return files;
}

function extractSessionId(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
  if (typeof payload.id === "string") return payload.id;
  if (typeof payload.session_id === "string") return payload.session_id;
  return "";
}

function extractSessionCwd(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
  return typeof payload.cwd === "string" ? payload.cwd : "";
}

function isUserMessage(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
  if (payload.role === "user" || payload.item?.role === "user") return true;
  return payload.type === "user_message" && typeof payload.message === "string";
}

function extractMessageText(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
  if (typeof payload.message === "string") return payload.message;
  return textFromContent(payload.content || payload.item?.content || payload.item?.message?.content);
}

function textFromContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((item) => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") return "";
      return item.text || item.input_text || item.output_text || "";
    })
    .filter(Boolean)
    .join(" ");
}

function normalizeTitleText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function isIgnoredUserTitleSource(value) {
  return value.startsWith("<environment_context>") || value.startsWith("# AGENTS.md instructions");
}

function truncateTitle(value, maxLength) {
  const firstSentence = value.match(/^.+?[。！？.!?]/u)?.[0]?.trim() || value;
  const chars = [...firstSentence];
  if (chars.length <= maxLength) return firstSentence;
  return `${chars.slice(0, Math.max(1, maxLength - 1)).join("")}…`;
}

function latestTimestamp(...values) {
  return values.filter(Boolean).sort().at(-1) || "";
}

function safeReadDir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

module.exports = {
  readCodexSessionSummaries,
  readSessionFileSummary,
  findCodexSessionFiles,
};
