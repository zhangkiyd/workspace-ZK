import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("secondary home modules stay visible in the left sidebar", () => {
  assert.match(appSource, /activeScope === "home"/);
  assert.match(appSource, /openNovelShelf/);
  assert.match(appSource, /openSettings/);
  assert.match(appSource, /openCodexArt/);
  assert.match(appSource, /openSkillManager/);
  assert.match(appSource, />小说管理</);
  assert.match(appSource, />全局配置</);
  assert.match(appSource, />Codex 会话管理</);
});

test("book detail view uses book navigation instead of home module cards", () => {
  assert.match(appSource, /const hideSideRail = activeScope === "novel"/);
  assert.match(appSource, /className="book-workbench-stack"/);
  assert.match(appSource, /className="book-nav-card"/);
  assert.match(appSource, /className="book-session-card"/);
  assert.match(appSource, /data-testid="book-workbench-nav"/);
  assert.match(appSource, /返回书架/);
});

test("book detail view hides the vertical ZK workspace rail", () => {
  assert.match(appSource, /const hideSideRail = activeScope === "novel"/);
  assert.match(appSource, /!hideSideRail && <aside className="side-rail"/);
  assert.doesNotMatch(appSource, /收起工作台/);
  assert.doesNotMatch(appSource, /展开工作台/);
});

test("opening a book switches directly into the novel detail workspace", () => {
  const openProjectMatch = appSource.match(/const openProject = \(projectId: string\) => \{([\s\S]*?)\n  \};/);
  assert.ok(openProjectMatch, "openProject handler should exist");
  assert.match(openProjectMatch[1], /setActiveScope\("novel"\)/);
  assert.match(openProjectMatch[1], /setActiveView\("reader"\)/);
  assert.doesNotMatch(openProjectMatch[1], /setSideRailCollapsed/);
});

test("book detail view always shows a horizontal book navigation row", () => {
  assert.match(appSource, /activeScope === "novel" && \(/);
  assert.match(appSource, /className="book-workbench-nav"/);
  assert.match(appSource, /data-testid="book-workbench-nav"/);
  assert.match(appSource, /aria-label="书内模块切换"/);
  assert.match(appSource, /views\.map\(\(view\) =>/);
  assert.match(appSource, /onClick=\{\(\) => setActiveView\(view\.id\)\}/);
  assert.match(appSource, /<BookSessionMini/);
  assert.doesNotMatch(appSource, /content-grid \$\{showBookTerminal/);
});

test("book workbench bar can return directly to the bookshelf", () => {
  assert.match(appSource, /className="book-nav-card"/);
  assert.match(appSource, /onClick=\{openNovelShelf\}/);
  assert.match(appSource, /返回书架/);
  assert.doesNotMatch(appSource, /className="rail-collapsed-actions"/);
});

test("book session controls live in a separate card from module navigation", () => {
  assert.match(appSource, /<div className="book-workbench-stack"/);
  assert.match(appSource, /<div className="book-nav-card"/);
  assert.match(appSource, /<div className="book-session-card"/);
  assert.match(stylesSource, /\.book-workbench-stack/);
  assert.match(stylesSource, /\.book-nav-card/);
  assert.match(stylesSource, /\.book-session-card/);
  assert.doesNotMatch(stylesSource, /\.book-workbench-bar \{/);
});

test("book detail surface fills the page instead of sitting in a card frame", () => {
  assert.match(stylesSource, /\.book-detail-shell \.content-grid/);
  assert.match(stylesSource, /\.book-detail-shell \.page-surface/);
  assert.match(stylesSource, /height: 100vh/);
  assert.match(stylesSource, /box-shadow: none/);
});
