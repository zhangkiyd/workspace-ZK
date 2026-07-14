import assert from "node:assert/strict";
import test from "node:test";

import codexBookSessionBinding from "./codex-book-session-binding.cjs";

const { createCodexBookSessionBinding } = codexBookSessionBinding;

test("createCodexBookSessionBinding keeps book cwd and session cwd separate", () => {
  const binding = createCodexBookSessionBinding({
    key: "book-key",
    cwd: "/Users/demo/workspace-ZK/examples/demo-book",
    label: "凤影密令",
    session: {
      id: "019e3a0d-cd56-78f3-b075-9c296b672071",
      threadName: "前端",
      updatedAt: "2026-05-18T07:47:29.981168Z",
      cwd: "/Users/demo/projects/frontend",
    },
    now: "2026-07-09T11:20:00.000Z",
  });

  assert.equal(binding.cwd, "/Users/demo/workspace-ZK/examples/demo-book");
  assert.equal(binding.sessionCwd, "/Users/demo/projects/frontend");
  assert.equal(binding.threadName, "前端");
  assert.equal(binding.boundAt, "2026-07-09T11:20:00.000Z");
});
