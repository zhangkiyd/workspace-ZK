const { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function deleteCodexSessionFiles(sessionId, options = {}) {
  const safeSessionId = normalizeSessionId(sessionId);
  const codexHome = path.resolve(options.codexHome || path.join(os.homedir(), ".codex"));
  const sessionsRoot = path.join(codexHome, "sessions");
  const indexPath = path.join(codexHome, "session_index.jsonl");
  const deletedFiles = [];

  for (const filePath of findCodexSessionFiles(sessionsRoot)) {
    const meta = readSessionMeta(filePath);
    if (meta?.id !== safeSessionId) continue;
    assertInside(filePath, sessionsRoot);
    rmSync(filePath, { force: true });
    deletedFiles.push(filePath);
  }

  const removedIndexEntries = removeSessionIndexEntries(indexPath, safeSessionId);
  if (deletedFiles.length === 0 && removedIndexEntries === 0) {
    throw new Error(`没有找到 Codex session：${safeSessionId}`);
  }

  return {
    sessionId: safeSessionId,
    deletedFiles,
    removedIndexEntries,
  };
}

function deleteCodexSessionsFiles(sessionIds, options = {}) {
  if (!Array.isArray(sessionIds)) throw new Error("需要提供 Codex session id 列表。");
  const safeSessionIds = [...new Set(sessionIds.map(normalizeSessionId))];
  if (safeSessionIds.length === 0) throw new Error("需要至少选择一个 Codex session。");

  const results = safeSessionIds.map((sessionId) => deleteCodexSessionFiles(sessionId, options));
  return {
    sessionIds: safeSessionIds,
    deletedFiles: results.flatMap((result) => result.deletedFiles),
    removedIndexEntries: results.reduce((sum, result) => sum + result.removedIndexEntries, 0),
    results,
  };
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

function removeSessionIndexEntries(indexPath, sessionId) {
  if (!existsSync(indexPath)) return 0;
  const lines = readFileSync(indexPath, "utf8").split(/\r?\n/);
  const kept = [];
  let removed = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const raw = JSON.parse(line);
      if (raw && raw.id === sessionId) {
        removed += 1;
        continue;
      }
    } catch {
      kept.push(line);
      continue;
    }
    kept.push(line);
  }

  if (removed > 0) writeFileSync(indexPath, kept.length ? `${kept.join("\n")}\n` : "");
  return removed;
}

function readSessionMeta(filePath) {
  try {
    const firstLine = readFileSync(filePath, "utf8").split(/\r?\n/, 1)[0];
    if (!firstLine) return null;
    const raw = JSON.parse(firstLine);
    const payload = raw && typeof raw.payload === "object" ? raw.payload : {};
    const id = typeof payload.id === "string" ? payload.id : "";
    return id ? { id } : null;
  } catch {
    return null;
  }
}

function assertInside(targetPath, rootPath) {
  const relative = path.relative(path.resolve(rootPath), path.resolve(targetPath));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("拒绝删除 Codex sessions 目录之外的文件。");
  }
}

function safeReadDir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

module.exports = {
  deleteCodexSessionFiles,
  deleteCodexSessionsFiles,
};
