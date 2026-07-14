import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import codexSessionTitle from "./codex-session-title.cjs";

const { buildCodexSessionFirstUserTitleIndex, renameCodexSession } = codexSessionTitle;

test("buildCodexSessionFirstUserTitleIndex uses the first real user message", async () => {
  const root = await makeTempCodexHome();
  const sessionId = "019f-title-session";
  const sessionPath = path.join(root, "sessions", "2026", "07", "09", "rollout-title.jsonl");
  await mkdir(path.dirname(sessionPath), { recursive: true });
  await writeFile(
    sessionPath,
    [
      JSON.stringify({ type: "session_meta", payload: { id: sessionId, cwd: "/tmp/book" } }),
      JSON.stringify({
        type: "response_item",
        payload: { type: "message", role: "user", content: [{ type: "input_text", text: "<environment_context> ignored" }] },
      }),
      JSON.stringify({
        type: "response_item",
        payload: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: "这是我沟通的第一句话，用来作为默认标题。第二句话不应该进标题。" }],
        },
      }),
      "",
    ].join("\n"),
  );

  const titles = buildCodexSessionFirstUserTitleIndex({ codexHome: root, maxLength: 24 });

  assert.equal(titles.get(sessionId), "这是我沟通的第一句话，用来作为默认标题。");
});

test("renameCodexSession updates session_index thread_name on disk", async () => {
  const root = await makeTempCodexHome();
  const indexPath = path.join(root, "session_index.jsonl");
  await mkdir(root, { recursive: true });
  await writeFile(
    indexPath,
    [
      JSON.stringify({ id: "target-session", thread_name: "old", updated_at: "2026-07-09T01:00:00Z" }),
      JSON.stringify({ id: "other-session", thread_name: "other", updated_at: "2026-07-09T02:00:00Z" }),
      "",
    ].join("\n"),
  );

  const result = renameCodexSession("target-session", "新的会话名字", { codexHome: root });

  assert.equal(result.threadName, "新的会话名字");
  assert.equal(result.updatedIndexEntries, 1);
  const lines = (await readFile(indexPath, "utf8")).trim().split(/\r?\n/).map((line) => JSON.parse(line));
  assert.equal(lines[0].thread_name, "新的会话名字");
  assert.equal(lines[0].codex_console_custom_thread_name, true);
  assert.equal(lines[1].thread_name, "other");
});

test("renameCodexSession creates an index entry for file-only sessions", async () => {
  const root = await makeTempCodexHome();
  const sessionId = "019f-file-only-rename";
  const sessionPath = path.join(root, "sessions", "2026", "07", "09", "rollout-file-only.jsonl");
  await mkdir(path.dirname(sessionPath), { recursive: true });
  await writeFile(
    sessionPath,
    [
      JSON.stringify({ timestamp: "2026-07-09T11:27:56.000Z", type: "session_meta", payload: { id: sessionId, cwd: "/tmp/book" } }),
      JSON.stringify({
        timestamp: "2026-07-09T11:27:57.000Z",
        type: "response_item",
        payload: { type: "message", role: "user", content: [{ type: "input_text", text: "第一句话" }] },
      }),
      "",
    ].join("\n"),
  );

  const result = renameCodexSession(sessionId, "后补索引名称", { codexHome: root });

  assert.equal(result.threadName, "后补索引名称");
  assert.equal(result.updatedIndexEntries, 1);
  const lines = (await readFile(path.join(root, "session_index.jsonl"), "utf8")).trim().split(/\r?\n/).map((line) => JSON.parse(line));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].id, sessionId);
  assert.equal(lines[0].thread_name, "后补索引名称");
  assert.equal(lines[0].codex_console_custom_thread_name, true);
});

async function makeTempCodexHome() {
  const root = await mkdir(path.join(os.tmpdir(), `codex-session-title-${Date.now()}-${Math.random()}`), {
    recursive: true,
  });
  return root;
}
