const { existsSync, readFileSync, readdirSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DEFAULT_TITLE_MAX_LENGTH = 36;

function buildCodexSessionFirstUserTitleIndex(options = {}) {
  const codexHome = path.resolve(options.codexHome || path.join(os.homedir(), ".codex"));
  const sessionsRoot = path.join(codexHome, "sessions");
  const maxLength = Number.isFinite(options.maxLength) ? Number(options.maxLength) : DEFAULT_TITLE_MAX_LENGTH;
  const result = new Map();

  for (const filePath of findCodexSessionFiles(sessionsRoot)) {
    const title = readFirstUserTitle(filePath, maxLength);
    if (title?.id && title.threadName) result.set(title.id, title.threadName);
  }

  return result;
}

function renameCodexSession(sessionId, threadName, options = {}) {
  const safeSessionId = normalizeSessionId(sessionId);
  const safeThreadName = normalizeThreadName(threadName);
  const codexHome = path.resolve(options.codexHome || path.join(os.homedir(), ".codex"));
  const indexPath = path.join(codexHome, "session_index.jsonl");
  const lines = existsSync(indexPath) ? readFileSync(indexPath, "utf8").split(/\r?\n/) : [];
  const nextLines = [];
  let updatedIndexEntries = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const raw = JSON.parse(line);
      if (raw && raw.id === safeSessionId) {
        raw.thread_name = safeThreadName;
        raw.codex_console_custom_thread_name = true;
        updatedIndexEntries += 1;
      }
      nextLines.push(JSON.stringify(raw));
    } catch {
      nextLines.push(line);
    }
  }

  if (updatedIndexEntries === 0) {
    const fileMeta = findCodexSessionFileMeta(path.join(codexHome, "sessions"), safeSessionId);
    if (!fileMeta) throw new Error(`没有找到 Codex session：${safeSessionId}`);
    nextLines.push(
      JSON.stringify({
        id: safeSessionId,
        thread_name: safeThreadName,
        codex_console_custom_thread_name: true,
        updated_at: fileMeta.updatedAt || new Date().toISOString(),
      }),
    );
    updatedIndexEntries = 1;
  }

  writeFileSync(indexPath, `${nextLines.join("\n")}\n`);
  return {
    sessionId: safeSessionId,
    threadName: safeThreadName,
    updatedIndexEntries,
  };
}

function findCodexSessionFileMeta(sessionsRoot, sessionId) {
  let best = null;
  for (const filePath of findCodexSessionFiles(sessionsRoot)) {
    const meta = readSessionFileMeta(filePath);
    if (meta?.id !== sessionId) continue;
    if (!best || meta.updatedAt > best.updatedAt) best = meta;
  }
  return best;
}

function readSessionFileMeta(filePath) {
  try {
    const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
    let id = "";
    let updatedAt = "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let raw;
      try {
        raw = JSON.parse(line);
      } catch {
        continue;
      }
      if (!id) id = extractSessionId(raw) || "";
      const timestamp = typeof raw.timestamp === "string" ? raw.timestamp : "";
      if (timestamp && timestamp > updatedAt) updatedAt = timestamp;
    }
    return id ? { id, updatedAt, path: filePath } : null;
  } catch {
    return null;
  }
}

function readFirstUserTitle(filePath, maxLength) {
  try {
    const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
    let sessionId = "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let raw;
      try {
        raw = JSON.parse(line);
      } catch {
        continue;
      }
      if (!sessionId) sessionId = extractSessionId(raw) || "";
      const role = raw?.payload?.role || raw?.payload?.item?.role;
      if (role !== "user") continue;
      const text = normalizeTitleText(extractMessageText(raw));
      if (!text || isIgnoredUserTitleSource(text)) continue;
      return sessionId ? { id: sessionId, threadName: truncateTitle(text, maxLength) } : null;
    }
  } catch {
    return null;
  }
  return null;
}

function extractSessionId(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
  if (typeof payload.id === "string") return payload.id;
  if (typeof payload.session_id === "string") return payload.session_id;
  return "";
}

function extractMessageText(raw) {
  const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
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
  return (
    value.startsWith("<environment_context>") ||
    value.startsWith("# AGENTS.md instructions")
  );
}

function truncateTitle(value, maxLength) {
  const firstSentence = value.match(/^.+?[。！？.!?]/u)?.[0]?.trim() || value;
  const chars = [...firstSentence];
  if (chars.length <= maxLength) return firstSentence;
  return `${chars.slice(0, Math.max(1, maxLength - 1)).join("")}…`;
}

function normalizeThreadName(value) {
  const name = normalizeTitleText(value);
  if (!name) throw new Error("会话名字不能为空。");
  return truncateTitle(name, 80);
}

function normalizeSessionId(value) {
  const id = String(value || "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{2,120}$/.test(id)) {
    throw new Error("非法 Codex session id。");
  }
  if (id.includes("/") || id.includes("\\") || id.includes("..")) {
    throw new Error("非法 Codex session id。");
  }
  return id;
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

function safeReadDir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

module.exports = {
  buildCodexSessionFirstUserTitleIndex,
  renameCodexSession,
};
