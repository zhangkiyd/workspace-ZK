import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const domainSource = readFileSync(new URL("../src/domain.ts", import.meta.url), "utf8");
const viteSource = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("home exposes a real skill manager entry", () => {
  assert.match(domainSource, /"skill-manager"/);
  assert.match(appSource, /openSkillManager/);
  assert.match(appSource, /Skill 管理/);
  assert.match(appSource, /<SkillManagerView returnHome=\{returnHome\}/);
});

test("skill manager scans real Codex and Claude skill roots", () => {
  assert.match(viteSource, /\/api\/skills\/scan/);
  assert.match(viteSource, /function scanSkillRoots/);
  assert.match(viteSource, /collectSkillsFromRoot/);
  assert.match(viteSource, /\.skill\.md/);
  assert.match(viteSource, /\.codex", "skills"/);
  assert.match(viteSource, /\.claude", "skills"/);
  assert.match(appSource, /fetch\("\/api\/skills\/scan"\)/);
});

test("skill manager keeps configured empty project roots selectable", () => {
  assert.match(appSource, /const rootOptions = useMemo\(\s*\(\) => roots,\s*\[roots\],\s*\)/);
  assert.match(appSource, /目录不存在/);
});

test("skill manager can open skill details from a row or dropdown", () => {
  assert.match(viteSource, /\/api\/skills\/read/);
  assert.match(viteSource, /function readSkillDetail/);
  assert.match(appSource, /type SkillDetailResponse/);
  assert.match(appSource, /selectedSkillKey/);
  assert.match(appSource, /function getSkillKey/);
  assert.match(appSource, /className="skill-picker"/);
  assert.match(appSource, /className="skill-detail-panel skill-detail-drawer"/);
  assert.match(appSource, /fetch\("\/api\/skills\/read"/);
  assert.match(appSource, /选择 skill 查看详情/);
});

test("skill manager can delete user skills while protecting system skills", () => {
  assert.match(viteSource, /\/api\/skills\/delete/);
  assert.match(viteSource, /deleteSkillFiles/);
  assert.match(appSource, /deleteSelectedSkill/);
  assert.match(appSource, /删除 skill/);
  assert.match(appSource, /global-codex-system/);
  assert.match(appSource, /系统内置 skill 不可删除/);
});

test("skill detail read failures are shown instead of endless loading text", () => {
  assert.match(appSource, /setSelectedSkillKey\(\(current\) =>/);
  assert.match(appSource, /读取失败：/);
  assert.match(appSource, /const skillDetailMarkdown =/);
  assert.match(appSource, /skillDetailStatus === "读取 skill 原文"/);
  assert.match(appSource, /<pre>\{skillDetailMarkdown\}<\/pre>/);
});

test("skill manager uses a project-first vertical layout", () => {
  assert.match(appSource, /className="skill-source-card"/);
  assert.match(appSource, /className="skill-source-select"/);
  assert.match(appSource, /className="skill-project-select"/);
  assert.match(appSource, /className="skill-list skill-list-panel"/);
  assert.match(appSource, /className="skill-detail-panel skill-detail-drawer"/);
  assert.match(stylesSource, /\.skill-layout\s*\{[\s\S]*grid-template-columns: 1fr;/);
  assert.doesNotMatch(stylesSource, /grid-template-columns: minmax\(230px, 300px\) minmax\(280px, 0\.95fr\) minmax\(340px, 1\.05fr\)/);
});

test("project skill selection respects path hierarchy and inline detail", () => {
  assert.match(appSource, /function getSkillSourceId/);
  assert.match(appSource, /function getSkillProjectPath/);
  assert.match(appSource, /function isSameOrChildProjectPath/);
  assert.match(appSource, /sourceIsProject/);
  assert.match(appSource, /projectRootFilter/);
  assert.match(appSource, /父路径 skill 会被其子路径项目继承/);
  assert.match(appSource, /selectedSkillKey === skillKey && \(/);
});

test("skill manager only exposes Codex and Claude roots", () => {
  assert.match(viteSource, /id: "project-codex"/);
  assert.match(viteSource, /id: "global-codex"/);
  assert.match(viteSource, /id: "global-codex-system"/);
  assert.match(viteSource, /id: "project-claude"/);
  assert.match(viteSource, /id: "global-claude"/);
  assert.doesNotMatch(viteSource, /Antigravity/);
  assert.doesNotMatch(viteSource, /id: "project-agents"/);
  assert.doesNotMatch(viteSource, /path\.join\(process\.cwd\(\), "\.agents", "skills"/);
  assert.doesNotMatch(viteSource, /skills\.bak/);
  assert.doesNotMatch(appSource, /项目: \.codex\/\.claude\/\.agents/);
});

test("manager dropdown selections scroll the selected row into view", () => {
  assert.match(appSource, /sessionRowRefs/);
  assert.match(appSource, /skillRowRefs/);
  assert.match(appSource, /scrollIntoView\(\{ behavior: "smooth", block: "center" \}\)/);
  assert.match(appSource, /visibleSessions\.some\(\(session\) => session\.id === selectedSessionId\)/);
  assert.match(appSource, /visibleSkills\.some\(\(skill\) => getSkillKey\(skill\) === selectedSkillKey\)/);
});

test("duplicate skill rows do not look selected when idle", () => {
  const duplicateRule = stylesSource.match(/\.skill-row\.duplicate\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  assert.doesNotMatch(duplicateRule, /box-shadow:\s*inset 4px 0 0 var\(--mustard\)/);
  assert.match(duplicateRule, /border-color:\s*var\(--line\)/);
  assert.match(stylesSource, /\.skill-row\.selected\s*\{[\s\S]*box-shadow:\s*inset 4px 0 0 var\(--teal\)/);
});

test("skill detail drawer uses a distinct colored surface", () => {
  assert.match(stylesSource, /\.skill-detail-panel\s*\{\s*padding:\s*14px 14px 14px 16px/);
  assert.match(stylesSource, /background:\s*color-mix\(in srgb, var\(--mustard\) 10%, var\(--surface-2\)\)/);
  assert.match(stylesSource, /border:\s*1px solid color-mix\(in srgb, var\(--mustard\) 42%, var\(--line\)\)/);
  assert.match(stylesSource, /box-shadow:\s*[\s\S]*inset 4px 0 0 var\(--mustard\)/);
});

test("story markdown explorer presents actual file tree as the visual source of truth", () => {
  assert.match(appSource, /function buildStoryDocTree/);
  assert.match(appSource, /story-md-tree/);
  assert.match(appSource, /文件树/);
  assert.match(appSource, /真实 Markdown/);
  assert.match(appSource, /大纲\/大纲\.md/);
  assert.match(appSource, /设定\/世界观\/力量体系\.md/);
});

test("archive collects positioning and writing rules while publish metadata stays separate", () => {
  assert.match(appSource, /type StoryDocSection = "overview" \| "archive" \| "publish" \| "setting"/);
  assert.match(appSource, /\{ id: "archive", label: "档案"/);
  assert.match(appSource, /initialSection="archive"/);
  assert.match(appSource, /设定\/题材定位\.md/);
  assert.match(appSource, /设定\/写作规范\.md/);
  assert.match(viteSource, /type StoryDocSection = "overview" \| "archive" \| "publish" \| "setting"/);
  assert.match(viteSource, /isStoryArchiveDoc\(relativePath\)/);
  assert.match(viteSource, /if \(relativePath === "设定\/发布信息\.md"\) return "publish"/);
  assert.match(viteSource, /relativePath === "设定\/题材定位\.md"/);
  assert.match(viteSource, /relativePath === "设定\/写作规范\.md"/);
  assert.match(viteSource, /relativePath === "设定\/文风\.md"/);
  assert.match(viteSource, /archiveCount: docs\.filter\(\(doc\) => doc\.section === "archive"\)\.length/);
});

test("publish center reads markdown metadata and keeps platform cards in one column", () => {
  assert.match(appSource, /<PublishView[\s\S]*storyBook=\{currentStoryBook\}/);
  assert.match(appSource, /chapters=\{chapters\}/);
  assert.match(appSource, /parsePublishMetadata\(publishDoc.markdown\)/);
  assert.match(appSource, /doc\.path === "设定\/发布信息\.md"/);
  assert.match(appSource, /className="publish-metadata-panel"/);
  assert.match(appSource, /className="publish-tag-list"/);
  assert.match(appSource, /selectedAdapterId/);
  assert.match(appSource, /selectedChapterId/);
  assert.match(appSource, /queuePublishJob\(selectedAdapterId, selectedChapter\.id\)/);
  assert.match(appSource, /resolveStoryDocForSection/);
  assert.match(appSource, /onContextMenu=\{copyChapterTitle\}/);
  assert.match(appSource, /复制本章正文/);
  assert.match(appSource, /buildPublishChapterBody/);
  assert.match(appSource, /作品简介/);
  assert.match(appSource, /核心卖点/);
  assert.match(stylesSource, /\.adapter-list\s*\{[\s\S]*grid-template-columns:\s*1fr;/);
  assert.match(stylesSource, /\.publish-metadata-panel\s*\{/);
  assert.match(stylesSource, /\.publish-pipeline-wide\s*\{[\s\S]*grid-column:\s*1\s*\/\s*-1;/);
});

test("story markdown folders can collapse their child rows", () => {
  assert.match(appSource, /collapsedStoryTreeFolders/);
  assert.match(appSource, /toggleStoryTreeFolder/);
  assert.match(appSource, /visibleTreeRows/);
  assert.match(appSource, /aria-expanded=\{!collapsedStoryTreeFolders\.has\(row\.path\)\}/);
  assert.match(appSource, /isStoryTreeRowHidden/);
});
