import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPublishChapterBody,
  createPublishJob,
  getPublishChapterLabel,
  getPublishChapterTitle,
  getPublishableChapters,
  parsePublishMetadata,
  resolveStoryDocForSection,
} from "../src/publish-utils.mjs";

test("parsePublishMetadata reads the publishing markdown fields", () => {
  const metadata = parsePublishMetadata(`# 作品发布信息

## 书本名称

穿越后我在古代当女探

## 目标读者

女频

## 作品标签

- 女强
- 穿越、权谋

## 主角名

- 沈惊凰
- 萧玄策

## 作品简介

第一段简介。

第二段简介。

## 核心卖点

女特工穿越古代查案。
`);

  assert.deepEqual(metadata, {
    bookTitle: "穿越后我在古代当女探",
    audience: "女频",
    tags: ["女强", "穿越", "权谋"],
    protagonists: ["沈惊凰", "萧玄策"],
    summary: "第一段简介。\n\n第二段简介。",
    sellingPoint: "女特工穿越古代查案。",
  });
});

test("createPublishJob uses the selected adapter", () => {
  const job = createPublishJob({
    adapterId: "jjwxc",
    projectId: "story-file:book",
    chapterId: "chapter-001",
    now: new Date("2026-07-10T12:00:00+08:00"),
  });

  assert.equal(job.adapterId, "jjwxc");
  assert.equal(job.projectId, "story-file:book");
  assert.equal(job.chapterId, "chapter-001");
  assert.equal(job.status, "待确认");
});

test("buildPublishChapterBody copies the full selected chapter without its title", () => {
  assert.equal(
    buildPublishChapterBody(["第一段正文。", "", "第二段正文。", "第三段正文。"]),
    "第一段正文。\n\n第二段正文。\n\n第三段正文。",
  );
});

test("getPublishableChapters excludes outlines and empty chapters", () => {
  const chapters = getPublishableChapters([
    { id: "outline", volume: "细纲", body: ["内部细纲"] },
    { id: "empty", volume: "正文", body: [] },
    { id: "prose", volume: "正文", body: ["正式正文"] },
  ]);

  assert.deepEqual(chapters.map((chapter) => chapter.id), ["prose"]);
});

test("getPublishChapterLabel preserves the real chapter number instead of list position", () => {
  assert.equal(
    getPublishChapterLabel(
      { title: "雪夜重逢", focus: "正文/第003章_雪夜重逢.md" },
      1,
    ),
    "第003章",
  );
  assert.equal(getPublishChapterLabel({ title: "序章 风雪将至" }, 0), "序章");
});

test("getPublishChapterTitle removes chapter numbering for title-only copying", () => {
  assert.equal(getPublishChapterTitle("第002章 七皇子的温泉陷阱"), "七皇子的温泉陷阱");
  assert.equal(getPublishChapterTitle("第 32 章 雪夜回京"), "雪夜回京");
  assert.equal(getPublishChapterTitle("序章 风雪将至"), "风雪将至");
});

test("resolveStoryDocForSection never falls back across document sections", () => {
  const publishDoc = { path: "设定/发布信息.md", section: "publish" };
  assert.equal(resolveStoryDocForSection([publishDoc], "archive", publishDoc.path), undefined);
  assert.equal(resolveStoryDocForSection([publishDoc], "publish", publishDoc.path), publishDoc);
});
