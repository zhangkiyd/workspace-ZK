const { existsSync, rmSync } = require("node:fs");
const path = require("node:path");

const PROTECTED_ROOT_IDS = new Set(["global-codex-system"]);

function deleteSkillFiles({ skillPath, format, rootPath, rootId }) {
  const resolvedSkillPath = path.resolve(String(skillPath || ""));
  const resolvedRootPath = path.resolve(String(rootPath || ""));
  const safeRootId = String(rootId || "");

  if (PROTECTED_ROOT_IDS.has(safeRootId)) {
    throw new Error("系统内置 skill 不可删除。");
  }
  if (!resolvedSkillPath || !resolvedRootPath) {
    throw new Error("需要提供 skill 路径和来源目录。");
  }
  assertInside(resolvedSkillPath, resolvedRootPath, "拒绝删除 skill 目录之外的文件。");
  if (!existsSync(resolvedSkillPath)) throw new Error("skill 文件不存在或已经被删除。");

  let deletedPath;
  if (format === "SKILL.md-dir") {
    if (path.basename(resolvedSkillPath) !== "SKILL.md") throw new Error("目录型 skill 必须指向 SKILL.md。");
    deletedPath = path.dirname(resolvedSkillPath);
    if (deletedPath === resolvedRootPath) throw new Error("拒绝删除 skill 根目录。");
    assertInside(deletedPath, resolvedRootPath, "拒绝删除 skill 目录之外的文件。");
    rmSync(deletedPath, { recursive: true, force: true });
  } else if (format === "*.skill.md") {
    if (!resolvedSkillPath.endsWith(".skill.md")) throw new Error("单文件 skill 必须以 .skill.md 结尾。");
    deletedPath = resolvedSkillPath;
    rmSync(deletedPath, { force: true });
  } else {
    throw new Error("无法识别这个 skill 的文件格式。");
  }

  return {
    rootId: safeRootId,
    skillPath: resolvedSkillPath,
    deletedPath,
    format,
  };
}

function assertInside(targetPath, rootPath, message) {
  const relative = path.relative(rootPath, targetPath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(message);
}

module.exports = { deleteSkillFiles };
