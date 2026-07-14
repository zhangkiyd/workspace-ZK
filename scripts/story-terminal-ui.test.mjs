import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

test("book session tools are compact controls in the book workbench bar", () => {
  assert.match(appSource, /function BookSessionMini/);
  assert.match(appSource, /className="book-session-mini"/);
  assert.match(appSource, /const terminalCommand = codexBinding \? `codex resume -C/);
  assert.match(appSource, /openExternalTerminal/);
  assert.match(appSource, /绑定 ID/);
  assert.match(appSource, /恢复到 Terminal/);
  assert.doesNotMatch(appSource, /function BookTerminalPanel/);
  assert.doesNotMatch(appSource, /className="book-terminal-panel"/);
  assert.doesNotMatch(appSource, /showBookTerminal/);
  assert.doesNotMatch(appSource, /const newCodexCommand = `codex -C/);
  assert.doesNotMatch(appSource, /复制恢复命令/);
  assert.doesNotMatch(appSource, /复制新建命令/);
});

test("book terminal no longer shows writing prompt templates beside the reader", () => {
  assert.doesNotMatch(appSource, /promptPreview/);
  assert.doesNotMatch(appSource, /复制提示词/);
  assert.doesNotMatch(appSource, /data-testid="prompt-preview-card"/);
  assert.doesNotMatch(appSource, /terminal-template-grid/);
  assert.doesNotMatch(appSource, /sendRawInput\(`\$\{prompt\}\\r`\)/);
});

test("story terminal shows refresh feedback next to the session picker", () => {
  assert.match(appSource, /data-testid="story-session-refresh-status"/);
  assert.match(appSource, /正在刷新 Codex 会话/);
  assert.match(appSource, /刷新成功/);
});

test("story extension defaults to the current workspace instead of an author-specific path", () => {
  assert.match(appSource, /usePersistentState\("ks\.storyRootPath", "\."\)/);
  assert.doesNotMatch(appSource, /\/Users\/kz/);
});
