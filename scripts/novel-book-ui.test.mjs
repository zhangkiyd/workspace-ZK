import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("local sample deletion counts scanned file books as remaining books", () => {
  assert.match(appSource, /const remainingBookCount =/);
  assert.match(appSource, /storyFileBooks\.length/);
  assert.doesNotMatch(appSource, /if \(projects\.length <= 1\)/);
});

test("bookshelf shows one entry when a file-backed book matches a local project", () => {
  assert.match(appSource, /const shelfProjects = useMemo\(\(\) => getVisibleShelfProjects\(fileProjects, projects\)/);
  assert.match(appSource, /function getVisibleShelfProjects/);
  assert.match(appSource, /function getProjectDedupKeys/);
  assert.match(appSource, /workspacePath: book\.rootPath/);
});

test("file-backed book modules use left navigation as the only section switcher", () => {
  assert.doesNotMatch(appSource, /className="story-doc-tabs"/);
  assert.doesNotMatch(appSource, /aria-label="Markdown 文件分类"/);
  assert.doesNotMatch(appSource, /\["graph", "图谱"\]/);
  assert.match(appSource, /<MarkdownPreview markdown=\{selectedDoc\.markdown\}/);
});

test("file-backed books can refresh markdown after external Codex edits", () => {
  assert.match(appSource, /void scanStoryWorkspace\(\{ preserveSelection: true, silent: true \}\)/);
  assert.match(appSource, /activeScope === "novel"/);
  assert.match(appSource, /刷新本书/);
  assert.match(appSource, /refreshBook=\{\(\) => void scanStoryWorkspace\(\{ preserveSelection: true \}\)\}/);
  assert.match(appSource, /设定\/写作规范\.md/);
  assert.doesNotMatch(appSource, /设定\/文风\.md/);
});

test("reader returns to the top of the chapter after page changes", () => {
  assert.match(appSource, /readerPageRef/);
  assert.match(appSource, /selectedChapter\?\.id/);
  assert.match(appSource, /closest\("\.page-surface"\)/);
  assert.match(appSource, /scrollTo\(\{ top: 0, behavior: "auto" \}\)/);
});

test("reader uses a scrollable directory drawer instead of a permanent chapter rail", () => {
  assert.match(appSource, /const \[directoryOpen, setDirectoryOpen\] = useState\(false\)/);
  assert.match(appSource, /const \[directoryClosing, setDirectoryClosing\] = useState\(false\)/);
  assert.match(appSource, /closeDirectory/);
  assert.match(appSource, /className="reader-header-tools"/);
  assert.match(appSource, /reader-directory-layer \$\{directoryClosing \? "closing" : ""\}/);
  assert.match(appSource, /className="reader-directory-panel"/);
  assert.match(appSource, /className="reader-directory-close"/);
  assert.match(appSource, /className="reader-chapter-scroll"/);
  assert.match(appSource, /setDirectoryOpen\(false\)/);
  assert.match(stylesSource, /\.reader-directory-layer\s*\{[\s\S]*justify-items: end;/);
  assert.match(stylesSource, /\.reader-directory-layer\.closing/);
  assert.doesNotMatch(appSource, /className="reader-tool-dock"/);
  assert.doesNotMatch(appSource, /chaptersCollapsed/);
  assert.doesNotMatch(appSource, /className="reader-chapters"/);
});

test("reader font button opens a popover with stepper controls", () => {
  assert.match(appSource, /const \[fontPanelOpen, setFontPanelOpen\] = useState\(false\)/);
  assert.match(appSource, /const \[readerFontSize, setReaderFontSize\] = useState/);
  assert.match(appSource, /className="reader-font-control"/);
  assert.match(appSource, /className="reader-font-popover"/);
  assert.match(appSource, /className="reader-font-stepper"/);
  assert.match(appSource, /style=\{\{ fontSize: `\$\{readerFontSize\}px` \}\}/);
  assert.match(stylesSource, /\.reader-font-popover/);
  assert.match(stylesSource, /\.reader-font-stepper/);
});

test("reader shows chapter word counts", () => {
  assert.match(appSource, /function countChapterWords/);
  assert.match(appSource, /function formatChapterWordCount/);
  assert.match(appSource, /const selectedWordCount =/);
  assert.match(appSource, /formatChapterWordCount\(selectedWordCount\)/);
  assert.match(appSource, /formatChapterWordCount\(countChapterWords\(currentProject, chapter\)\)/);
});

test("reader word counts prefer the real chapter body before fallback preview copy", () => {
  const countFunction = appSource.match(/function countChapterWords[\s\S]*?\n}\n\nfunction formatChapterWordCount/);
  assert.ok(countFunction, "countChapterWords should stay near formatChapterWordCount");
  assert.match(countFunction[0], /chapter\?\.body\?\.length\s*\?\s*chapter\.body\s*:\s*makeReaderParagraphs/);
  assert.match(countFunction[0], /countReadableWords/);
  assert.doesNotMatch(countFunction[0], /return makeReaderParagraphs\(project, chapter\)\.join\(""\)/);
});

test("reader refreshes file-backed prose on focus and uses stable paragraph keys", () => {
  assert.match(appSource, /const \[storyRenderVersion, setStoryRenderVersion\] = useState\(0\)/);
  assert.match(appSource, /setStoryRenderVersion\(\(version\) => version \+ 1\)/);
  assert.match(appSource, /key=\{`\$\{currentProject\.id\}-\$\{storyRenderVersion\}`\}/);
  assert.match(appSource, /const refreshVisibleBook = \(\) =>/);
  assert.match(appSource, /window\.addEventListener\("focus", refreshVisibleBook\)/);
  assert.match(appSource, /document\.addEventListener\("visibilitychange", refreshVisibleBook\)/);
  assert.match(appSource, /key=\{`\$\{selectedChapter\.id\}-\$\{index\}`\}/);
  assert.doesNotMatch(appSource, /<p key=\{paragraph\}>/);
});

test("reader header keeps the reading tools next to the novel title", () => {
  assert.match(appSource, /className="reader-book-head"/);
  assert.match(appSource, /className="reader-book-title"/);
  assert.match(appSource, /className="reader-header-tools"/);
  assert.match(appSource, />目录</);
  assert.match(appSource, />夜间</);
  assert.match(appSource, />字号</);
});
