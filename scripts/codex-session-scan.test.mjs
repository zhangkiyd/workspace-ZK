import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import codexSessionScan from "./codex-session-scan.cjs";

const { readCodexSessionSummaries } = codexSessionScan;

test("readCodexSessionSummaries includes sessions that are not in session_index", async () => {
  const root = await makeTempCodexHome();
  const sessionId = "019f-file-only-session";
  const sessionPath = path.join(root, "sessions", "2026", "07", "09", `rollout-${sessionId}.jsonl`);
  await mkdir(path.dirname(sessionPath), { recursive: true });
  await writeFile(
    sessionPath,
    [
      JSON.stringify({
        timestamp: "2026-07-09T11:27:56.000Z",
        type: "session_meta",
        payload: { id: sessionId, session_id: sessionId, cwd: "/tmp/凤影密令" },
      }),
      JSON.stringify({
        timestamp: "2026-07-09T11:27:57.000Z",
        type: "response_item",
        payload: { type: "message", role: "user", content: [{ type: "input_text", text: "现在几点了" }] },
      }),
      JSON.stringify({ timestamp: "2026-07-09T11:28:01.000Z", type: "event_msg", payload: { type: "task_complete" } }),
      "",
    ].join("\n"),
  );

  const sessions = readCodexSessionSummaries(Number.POSITIVE_INFINITY, { codexHome: root });
  const found = sessions.find((session) => session.id === sessionId);

  assert.ok(found, "file-only session should be listed");
  assert.equal(found.threadName, "现在几点了");
  assert.equal(found.cwd, "/tmp/凤影密令");
  assert.equal(found.updatedAt, "2026-07-09T11:28:01.000Z");
});

test("readCodexSessionSummaries keeps custom names from session_index", async () => {
  const root = await makeTempCodexHome();
  const sessionId = "019f-custom-name-session";
  const sessionPath = path.join(root, "sessions", "2026", "07", "09", `rollout-${sessionId}.jsonl`);
  await mkdir(path.dirname(sessionPath), { recursive: true });
  await writeFile(
    sessionPath,
    [
      JSON.stringify({ timestamp: "2026-07-09T01:00:00.000Z", type: "session_meta", payload: { id: sessionId, cwd: "/tmp/book" } }),
      JSON.stringify({
        timestamp: "2026-07-09T01:00:01.000Z",
        type: "response_item",
        payload: { type: "message", role: "user", content: [{ type: "input_text", text: "原始第一句话" }] },
      }),
      "",
    ].join("\n"),
  );
  await writeFile(
    path.join(root, "session_index.jsonl"),
    `${JSON.stringify({
      id: sessionId,
      thread_name: "我手动改过的名字",
      codex_console_custom_thread_name: true,
      updated_at: "2026-07-09T01:00:02.000Z",
    })}\n`,
  );

  const sessions = readCodexSessionSummaries(Number.POSITIVE_INFINITY, { codexHome: root });
  const found = sessions.find((session) => session.id === sessionId);

  assert.equal(found?.threadName, "我手动改过的名字");
  assert.equal(found?.cwd, "/tmp/book");
});

async function makeTempCodexHome() {
  return mkdir(path.join(os.tmpdir(), `codex-session-scan-${Date.now()}-${Math.random()}`), { recursive: true });
}
