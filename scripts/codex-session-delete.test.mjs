import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import codexSessionDelete from "./codex-session-delete.cjs";

const { deleteCodexSessionFiles, deleteCodexSessionsFiles } = codexSessionDelete;

test("deleteCodexSessionFiles removes matching session files and index entries", async () => {
  const root = await makeTempCodexHome();
  const sessionId = "019f-test-session";
  const sessionPath = path.join(root, "sessions", "2026", "07", "09", "rollout-test.jsonl");
  const otherPath = path.join(root, "sessions", "2026", "07", "09", "rollout-other.jsonl");
  await mkdir(path.dirname(sessionPath), { recursive: true });
  await writeFile(
    sessionPath,
    JSON.stringify({ type: "session_meta", payload: { id: sessionId, cwd: "/tmp/book" } }) + "\n",
  );
  await writeFile(
    otherPath,
    JSON.stringify({ type: "session_meta", payload: { id: "keep-session", cwd: "/tmp/other" } }) + "\n",
  );
  await writeFile(
    path.join(root, "session_index.jsonl"),
    [
      JSON.stringify({ id: sessionId, thread_name: "delete me", updated_at: "2026-07-09T01:00:00Z" }),
      JSON.stringify({ id: "keep-session", thread_name: "keep me", updated_at: "2026-07-09T02:00:00Z" }),
      "",
    ].join("\n"),
  );

  const result = deleteCodexSessionFiles(sessionId, { codexHome: root });

  assert.equal(result.sessionId, sessionId);
  assert.equal(result.deletedFiles.length, 1);
  assert.equal(result.removedIndexEntries, 1);
  await assert.rejects(readFile(sessionPath, "utf8"), /ENOENT/);
  assert.match(await readFile(otherPath, "utf8"), /keep-session/);
  assert.equal(
    await readFile(path.join(root, "session_index.jsonl"), "utf8"),
    `${JSON.stringify({ id: "keep-session", thread_name: "keep me", updated_at: "2026-07-09T02:00:00Z" })}\n`,
  );
});

test("deleteCodexSessionFiles rejects unsafe ids", async () => {
  const root = await makeTempCodexHome();
  assert.throws(() => deleteCodexSessionFiles("../bad", { codexHome: root }), /非法/);
});

test("deleteCodexSessionsFiles deletes multiple unique sessions", async () => {
  const root = await makeTempCodexHome();
  const firstPath = path.join(root, "sessions", "2026", "07", "09", "rollout-first.jsonl");
  const secondPath = path.join(root, "sessions", "2026", "07", "09", "rollout-second.jsonl");
  const keepPath = path.join(root, "sessions", "2026", "07", "09", "rollout-keep.jsonl");
  await mkdir(path.dirname(firstPath), { recursive: true });
  await writeFile(firstPath, JSON.stringify({ type: "session_meta", payload: { id: "first-session" } }) + "\n");
  await writeFile(secondPath, JSON.stringify({ type: "session_meta", payload: { id: "second-session" } }) + "\n");
  await writeFile(keepPath, JSON.stringify({ type: "session_meta", payload: { id: "keep-session" } }) + "\n");
  await writeFile(
    path.join(root, "session_index.jsonl"),
    [
      JSON.stringify({ id: "first-session", thread_name: "first", updated_at: "2026-07-09T01:00:00Z" }),
      JSON.stringify({ id: "second-session", thread_name: "second", updated_at: "2026-07-09T02:00:00Z" }),
      JSON.stringify({ id: "keep-session", thread_name: "keep", updated_at: "2026-07-09T03:00:00Z" }),
      "",
    ].join("\n"),
  );

  const result = deleteCodexSessionsFiles(["first-session", "second-session", "first-session"], { codexHome: root });

  assert.deepEqual(result.sessionIds, ["first-session", "second-session"]);
  assert.equal(result.deletedFiles.length, 2);
  assert.equal(result.removedIndexEntries, 2);
  await assert.rejects(readFile(firstPath, "utf8"), /ENOENT/);
  await assert.rejects(readFile(secondPath, "utf8"), /ENOENT/);
  assert.match(await readFile(keepPath, "utf8"), /keep-session/);
  assert.equal(
    await readFile(path.join(root, "session_index.jsonl"), "utf8"),
    `${JSON.stringify({ id: "keep-session", thread_name: "keep", updated_at: "2026-07-09T03:00:00Z" })}\n`,
  );
});

async function makeTempCodexHome() {
  const root = await mkdir(path.join(os.tmpdir(), `codex-session-delete-${Date.now()}-${Math.random()}`), {
    recursive: true,
  });
  return root;
}
