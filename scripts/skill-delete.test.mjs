import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
let deleteSkillFiles;
try {
  ({ deleteSkillFiles } = require("./skill-delete.cjs"));
} catch {
  deleteSkillFiles = undefined;
}

test("skill deletion helper is available", () => {
  assert.equal(typeof deleteSkillFiles, "function");
});

test("deletes a scanned directory-style skill without deleting its root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-skill-root-"));
  const skillDir = path.join(root, "example-skill");
  const skillPath = path.join(skillDir, "SKILL.md");
  await mkdir(skillDir);
  await writeFile(skillPath, "---\nname: example-skill\n---\n");

  const result = deleteSkillFiles({
    skillPath,
    format: "SKILL.md-dir",
    rootPath: root,
    rootId: "project-codex",
  });

  assert.equal(result.deletedPath, skillDir);
  assert.equal(existsSync(skillDir), false);
  assert.equal(existsSync(root), true);
});

test("deletes a scanned single-file Claude skill", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-claude-root-"));
  const skillPath = path.join(root, "example.skill.md");
  await writeFile(skillPath, "---\nname: example\n---\n");

  const result = deleteSkillFiles({
    skillPath,
    format: "*.skill.md",
    rootPath: root,
    rootId: "global-claude",
  });

  assert.equal(result.deletedPath, skillPath);
  assert.equal(existsSync(skillPath), false);
});

test("refuses to delete built-in Codex system skills", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-system-root-"));
  const skillDir = path.join(root, "system-skill");
  const skillPath = path.join(skillDir, "SKILL.md");
  await mkdir(skillDir);
  await writeFile(skillPath, "system");

  assert.throws(
    () =>
      deleteSkillFiles({
        skillPath,
        format: "SKILL.md-dir",
        rootPath: root,
        rootId: "global-codex-system",
      }),
    /系统.*不可删除/,
  );
  assert.equal(existsSync(skillPath), true);
});

test("refuses paths outside the declared skill root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-safe-root-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-outside-"));
  const skillPath = path.join(outside, "SKILL.md");
  await writeFile(skillPath, "outside");

  assert.throws(
    () =>
      deleteSkillFiles({
        skillPath,
        format: "SKILL.md-dir",
        rootPath: root,
        rootId: "project-codex",
      }),
    /目录之外/,
  );
  assert.equal(existsSync(skillPath), true);
});

test("refuses to delete the skill root itself", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-zk-root-guard-"));
  const skillPath = path.join(root, "SKILL.md");
  await writeFile(skillPath, "root skill");

  assert.throws(
    () =>
      deleteSkillFiles({
        skillPath,
        format: "SKILL.md-dir",
        rootPath: root,
        rootId: "project-codex",
      }),
    /根目录/,
  );
  assert.equal(existsSync(root), true);
});
