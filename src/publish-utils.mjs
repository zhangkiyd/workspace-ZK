export function parsePublishMetadata(markdown) {
  const sections = new Map();
  let activeHeading = "";

  markdown.split(/\r?\n/).forEach((rawLine) => {
    const heading = rawLine.trim().match(/^##\s+(.+)$/);
    if (heading) {
      activeHeading = heading[1].trim();
      sections.set(activeHeading, []);
      return;
    }
    if (!activeHeading || rawLine.trim().startsWith("<!--")) return;
    sections.get(activeHeading)?.push(rawLine);
  });

  const sectionLines = (...headings) => {
    const lines = headings.flatMap((heading) => sections.get(heading) ?? []);
    return lines
      .map((line) => line.trim().replace(/^[-*+]\s+/, ""))
      .filter(Boolean);
  };
  const firstValue = (...headings) => sectionLines(...headings)[0] ?? "";
  const listValue = (...headings) =>
    sectionLines(...headings).flatMap((line) =>
      line
        .split(/[，,、/]/)
        .map((item) => item.trim())
        .filter(Boolean),
    );
  const proseValue = (...headings) => sectionLines(...headings).join("\n\n");

  return {
    bookTitle: firstValue("书本名称", "书名", "作品名称"),
    audience: firstValue("目标读者", "目标受众", "受众"),
    tags: listValue("作品标签", "标签"),
    protagonists: listValue("主角名", "主角", "主要角色"),
    summary: proseValue("作品简介", "简介"),
    sellingPoint: proseValue("核心卖点", "卖点"),
  };
}

export function createPublishJob({ adapterId, projectId, chapterId, now = new Date() }) {
  return {
    id: `job-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    adapterId,
    projectId,
    chapterId,
    status: "待确认",
    createdAt: now.toLocaleString("zh-CN", { hour12: false }),
  };
}

export function buildPublishChapterBody(paragraphs) {
  return paragraphs
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .join("\n\n");
}

export function getPublishableChapters(chapters) {
  return chapters.filter(
    (chapter) => chapter.volume === "正文" && buildPublishChapterBody(chapter.body ?? []).length > 0,
  );
}

export function getPublishChapterLabel(chapter, fallbackIndex) {
  const source = `${chapter.focus ?? ""}\n${chapter.title ?? ""}`;
  return source.match(/第\s*0*(\d+)\s*章/)?.[0]?.replace(/\s+/g, "") ??
    source.match(/(?:序章|楔子|前言|后记|番外(?:\s*[一二三四五六七八九十\d]+)?)/)?.[0]?.replace(/\s+/g, "") ??
    `第${String(fallbackIndex + 1).padStart(3, "0")}章`;
}

export function getPublishChapterTitle(title) {
  return title
    .replace(/^\s*第\s*0*\d+\s*章[\s_：:、.-]*/u, "")
    .replace(/^\s*(?:序章|楔子|前言|后记|番外(?:\s*[一二三四五六七八九十\d]+)?)[\s_：:、.-]*/u, "")
    .trim();
}

export function resolveStoryDocForSection(docs, activeSection, selectedPath) {
  const docsForSection = docs.filter((doc) => doc.section === activeSection);
  return docsForSection.find((doc) => doc.path === selectedPath) ?? docsForSection[0];
}
