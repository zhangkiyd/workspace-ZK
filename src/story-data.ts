import {
  initialProjectChapters,
  initialProjectWorldCards,
  initialProjects,
  phoenixChapters,
} from "./data/novel";
import type { Chapter, Project, WorldCard } from "./domain";

export type StorySectionId = "overview" | "archive" | "setting" | "outline" | "prose" | "tracking" | "benchmark" | "reference";

export type StorySection = {
  id: StorySectionId;
  label: string;
  root: string;
  blurb: string;
};

export const storySections: StorySection[] = [
  { id: "overview", label: "概览", root: "概览", blurb: "书籍摘要、当前状态和工作指引。" },
  { id: "archive", label: "档案", root: "档案", blurb: "题材定位、写作规范、关系和项目规则。" },
  { id: "setting", label: "设定", root: "设定", blurb: "角色、势力、世界观和力量体系。" },
  { id: "outline", label: "大纲", root: "大纲", blurb: "卷纲、细纲、章节规划文件。" },
  { id: "prose", label: "正文", root: "正文", blurb: "章节正文和阅读版式文件。" },
  { id: "tracking", label: "追踪", root: "追踪", blurb: "伏笔、时间线、角色状态与上下文。" },
  { id: "benchmark", label: "对标", root: "对标", blurb: "拆文报告、剧情节奏和情绪模块。" },
  { id: "reference", label: "参考资料", root: "参考资料", blurb: "写作提示词与流程说明。" },
];

export type StoryBookMeta = Project & {
  premise?: string;
  leads?: string;
  audience?: string;
};

export type EnhancedChapter = Chapter & {
  summary?: string;
  focus?: string;
  hook?: string;
  body?: string[];
};

export type StoryDoc = {
  path: string;
  title: string;
  section: StorySectionId;
  summary: string;
  markdown: string;
  previewKind: "document" | "chapter";
  order: number;
};

export type StoryTreeFolder = {
  kind: "folder";
  path: string;
  title: string;
  children: StoryTreeNode[];
  summary: string;
};

export type StoryTreeFile = {
  kind: "file";
  path: string;
  title: string;
  section: StorySectionId;
  summary: string;
  markdown: string;
  previewKind: "document" | "chapter";
  order: number;
};

export type StoryTreeNode = StoryTreeFolder | StoryTreeFile;

export type StoryBook = StoryBookMeta & {
  defaultSection: StorySectionId;
  docs: StoryDoc[];
  tree: StoryTreeNode[];
  stats: {
    docCount: number;
    chapterCount: number;
    outlineCount: number;
    settingCount: number;
    trackingCount: number;
    benchmarkCount: number;
  };
};

const benchmarkTitle = "参考样例";

const storyBooks = buildStoryBooks();

export { storyBooks };

function buildStoryBooks(): StoryBook[] {
  const sourceBooks = initialProjects as StoryBookMeta[];
  return sourceBooks.map((project) => {
    const chapters = (initialProjectChapters[project.id] ?? []) as EnhancedChapter[];
    const worldCards = (initialProjectWorldCards[project.id] ?? []) as WorldCard[];
    const docs = buildDocs(project, chapters, worldCards);
    const tree = buildTree(docs);
    const stats = {
      docCount: docs.length,
      chapterCount: chapters.length,
      outlineCount: docs.filter((doc) => doc.path.startsWith("大纲/")).length,
      settingCount: docs.filter((doc) => doc.path.startsWith("设定/")).length,
      trackingCount: docs.filter((doc) => doc.path.startsWith("追踪/")).length,
      benchmarkCount: docs.filter((doc) => doc.path.startsWith("对标/")).length,
    };

    return {
      ...project,
      defaultSection: project.id === "phoenix-shadow-order" ? "outline" : "overview",
      docs,
      tree,
      stats,
    };
  });
}

function buildDocs(project: StoryBookMeta, chapters: EnhancedChapter[], worldCards: WorldCard[]): StoryDoc[] {
  const docs: StoryDoc[] = [];
  const volumes = groupBy(chapters, (chapter) => chapter.volume);
  const volumeEntries = [...volumes.entries()];

  docs.push({
    path: "概览/总览.md",
    title: "总览",
    section: "overview",
    summary: "书籍简介、状态、结构和当前工作指引。",
    previewKind: "document",
    order: 0,
    markdown: makeOverviewMarkdown(project, chapters, worldCards, volumeEntries),
  });
  docs.push({
    path: "概览/阅读指引.md",
    title: "阅读指引",
    section: "overview",
    summary: "告诉你从哪一个文件开始读。",
    previewKind: "document",
    order: 1,
    markdown: makeReadingGuideMarkdown(project, chapters),
  });

  docs.push({
    path: "设定/题材定位.md",
    title: "题材定位",
    section: "archive",
    summary: "一句话梗概、卖点和受众。",
    previewKind: "document",
    order: 10,
    markdown: makeGenreMarkdown(project),
  });
  docs.push({
    path: "设定/关系.md",
    title: "关系",
    section: "archive",
    summary: "主角关系网和人物张力。",
    previewKind: "document",
    order: 11,
    markdown: makeRelationshipMarkdown(project),
  });
  docs.push({
    path: "设定/角色/沈惊凰.md",
    title: "沈惊凰",
    section: "setting",
    summary: "女主设定与行动逻辑。",
    previewKind: "document",
    order: 12,
    markdown: makeCharacterMarkdown("沈惊凰", project.leads ?? "现代特工 / 女强", [
      "现代任务失手后穿越古代。",
      "擅长侦察、格斗、审讯和现场判断。",
      "外冷内硬，行动永远先于情绪。",
    ]),
  });
  docs.push({
    path: "设定/角色/萧玄策.md",
    title: "萧玄策",
    section: "setting",
    summary: "腹黑男主与权谋布局。",
    previewKind: "document",
    order: 13,
    markdown: makeCharacterMarkdown("萧玄策", "腹黑七皇子 / 病弱壳子", [
      "表面温和病弱，暗线布局极深。",
      "擅长借势、试探和心理压迫。",
      "对沈惊凰从利用走向托付。",
    ]),
  });
  docs.push({
    path: "设定/世界观/凤令.md",
    title: "凤令",
    section: "setting",
    summary: "翻案密钥与穿越线索。",
    previewKind: "document",
    order: 14,
    markdown: makeWorldMarkdown("凤令", [
      "不是普通令牌，而是藏着旧案真账的机关铜凤。",
      "开启条件与沈家血脉相关。",
      "它既是翻案证据，也是现代与古代之间的情绪锚点。",
    ]),
  });
  docs.push({
    path: "设定/世界观/穿越机制.md",
    title: "穿越机制",
    section: "setting",
    summary: "穿越事件与记忆保留的规则说明。",
    previewKind: "document",
    order: 15,
    markdown: makeWorldMarkdown("穿越机制", [
      "现代任务失败与古代醒来的瞬间构成故事起点。",
      "女主保留专业技能，但要重新理解古代规则。",
      "这让女强爽感和适应笑点同时成立。",
    ]),
  });
  worldCards.forEach((card, index) => {
    const title = card.title;
    const kindLabel = card.kind === "character" ? "角色" : card.kind === "faction" ? "势力" : card.kind === "rule" ? "规则" : "时间线";
    docs.push({
      path: `设定/${kindLabel}/${slug(title)}.md`,
      title,
      section: "setting",
      summary: card.meta,
      previewKind: "document",
      order: 20 + index,
      markdown: makeWorldCardMarkdown(title, card.meta, card.body, kindLabel),
    });
  });

  docs.push({
    path: "大纲/大纲.md",
    title: "全书大纲",
    section: "outline",
    summary: "卷级结构总览。",
    previewKind: "document",
    order: 30,
    markdown: makeOutlineOverviewMarkdown(project, volumeEntries),
  });
  volumeEntries.forEach(([volume, list], index) => {
    docs.push({
      path: `大纲/卷纲/${slug(volume)}.md`,
      title: volume,
      section: "outline",
      summary: `${list.length} 章的卷级摘要。`,
      previewKind: "document",
      order: 31 + index,
      markdown: makeVolumeMarkdown(volume, list),
    });
  });
  chapters.forEach((chapter, index) => {
    docs.push({
      path: `大纲/细纲/${fileNameForChapter(index + 1, chapter.title)}.md`,
      title: `第${String(index + 1).padStart(3, "0")}章`,
      section: "outline",
      summary: chapter.summary ?? chapter.title,
      previewKind: "chapter",
      order: 60 + index,
      markdown: makeChapterOutlineMarkdown(index + 1, chapter),
    });
  });

  chapters.forEach((chapter, index) => {
    docs.push({
      path: `正文/${fileNameForChapter(index + 1, chapter.title)}.md`,
      title: chapter.title,
      section: "prose",
      summary: chapter.summary ?? chapter.hook ?? chapter.title,
      previewKind: "chapter",
      order: 100 + index,
      markdown: makeProseMarkdown(index + 1, chapter),
    });
  });

  docs.push({
    path: "追踪/伏笔.md",
    title: "伏笔",
    section: "tracking",
    summary: "章节钩子与回收状态。",
    previewKind: "document",
    order: 200,
    markdown: makeTrackingHooksMarkdown(chapters),
  });
  docs.push({
    path: "追踪/时间线.md",
    title: "时间线",
    section: "tracking",
    summary: "卷级时间推进。",
    previewKind: "document",
    order: 201,
    markdown: makeTimelineMarkdown(chapters),
  });
  docs.push({
    path: "追踪/角色状态.md",
    title: "角色状态",
    section: "tracking",
    summary: "当前人物状态快照。",
    previewKind: "document",
    order: 202,
    markdown: makeStatusMarkdown(project, chapters),
  });
  docs.push({
    path: "追踪/上下文.md",
    title: "上下文",
    section: "tracking",
    summary: "最近一次写作上下文。",
    previewKind: "document",
    order: 203,
    markdown: makeContextMarkdown(project, chapters),
  });

  docs.push({
    path: `对标/${benchmarkTitle}/拆文报告.md`,
    title: "拆文报告",
    section: "benchmark",
    summary: "对标书拆文结论。",
    previewKind: "document",
    order: 300,
    markdown: makeBenchmarkReportMarkdown(project),
  });
  docs.push({
    path: `对标/${benchmarkTitle}/剧情/节奏.md`,
    title: "节奏",
    section: "benchmark",
    summary: "关键信息推进与爆发节奏。",
    previewKind: "document",
    order: 301,
    markdown: makeBenchmarkPacingMarkdown(project),
  });
  docs.push({
    path: `对标/${benchmarkTitle}/剧情/情绪模块.md`,
    title: "情绪模块",
    section: "benchmark",
    summary: "可复用的情绪模块。",
    previewKind: "document",
    order: 302,
    markdown: makeBenchmarkEmotionMarkdown(project),
  });

  docs.push({
    path: "参考资料/写作提示词.md",
    title: "写作提示词",
    section: "reference",
    summary: "适合 AI 续写的提示词骨架。",
    previewKind: "document",
    order: 400,
    markdown: makePromptMarkdown(project),
  });
  docs.push({
    path: "参考资料/工作流.md",
    title: "工作流",
    section: "reference",
    summary: "从概览到正文的浏览顺序。",
    previewKind: "document",
    order: 401,
    markdown: makeWorkflowMarkdown(project),
  });

  return docs.sort((a, b) => a.order - b.order);
}

function buildTree(docs: StoryDoc[]): StoryTreeNode[] {
  const root = new Map<string, TreeFolderAccumulator>();
  docs.forEach((doc) => {
    const parts = doc.path.split("/");
    insertDoc(root, parts, doc);
  });
  return [...root.values()].map((entry) => finalizeFolder(entry));
}

type TreeFolderAccumulator = {
  kind: "folder";
  title: string;
  path: string;
  children: Map<string, TreeFolderAccumulator | StoryTreeFile>;
  order: number;
  summary: string;
};

function insertDoc(root: Map<string, TreeFolderAccumulator>, parts: string[], doc: StoryDoc) {
  const [head, ...rest] = parts;
  const existing = root.get(head) ?? createFolder(head, head);
  root.set(head, existing);
  if (rest.length === 1) {
    existing.children.set(doc.path, {
      kind: "file",
      path: doc.path,
      title: doc.title,
      section: doc.section,
      summary: doc.summary,
      markdown: doc.markdown,
      previewKind: doc.previewKind,
      order: doc.order,
    });
    existing.summary = summarizeFolder(existing.children.size, doc.summary);
    return;
  }
  const nextKey = rest[0];
  const nextPath = parts.slice(0, parts.length - rest.length + 1).join("/");
  const child = (existing.children.get(nextKey) as TreeFolderAccumulator | undefined) ?? createFolder(nextKey, nextPath);
  existing.children.set(nextKey, child);
  if (rest.length > 1) {
    insertDoc(child.children as unknown as Map<string, TreeFolderAccumulator>, rest, doc);
  } else {
    child.children.set(doc.path, {
      kind: "file",
      path: doc.path,
      title: doc.title,
      section: doc.section,
      summary: doc.summary,
      markdown: doc.markdown,
      previewKind: doc.previewKind,
      order: doc.order,
    });
  }
  existing.summary = summarizeFolder(existing.children.size, doc.summary);
}

function createFolder(title: string, path: string): TreeFolderAccumulator {
  return { kind: "folder", title, path, children: new Map(), order: 0, summary: "文件夹" };
}

function finalizeFolder(folder: TreeFolderAccumulator): StoryTreeFolder {
  const children = [...folder.children.values()]
    .map((child) => (child.kind === "folder" ? finalizeFolder(child) : child))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return a.title.localeCompare(b.title, "zh-CN");
    });
  return {
    kind: "folder",
    path: folder.path,
    title: folder.title,
    summary: folder.summary,
    children,
  };
}

function summarizeFolder(count: number, seed: string) {
  return `${count} 个条目 · ${seed}`;
}

function groupBy<T>(items: T[], resolver: (item: T) => string) {
  const map = new Map<string, T[]>();
  items.forEach((item) => {
    const key = resolver(item);
    const bucket = map.get(key) ?? [];
    bucket.push(item);
    map.set(key, bucket);
  });
  return map;
}

function makeOverviewMarkdown(
  project: StoryBookMeta,
  chapters: EnhancedChapter[],
  worldCards: WorldCard[],
  volumeEntries: [string, EnhancedChapter[]][],
) {
  const sections = storySections
    .map((section) => `- ${section.label}：${section.blurb}`)
    .join("\n");
  const volumes = volumeEntries
    .map(([volume, list]) => `- ${volume}：${list.length} 章`)
    .join("\n");
  const leadLine = project.leads ?? "待补充";
  return `# ${project.title}

## 一句话梗概
${project.pitch}

## 当前状态
- 类型：${project.genre}
- 状态：${project.status}
- 规划完成：${project.progress}%
- 目标受众：${project.audience ?? "待补充"}

## 核心人设
${leadLine}

## 结构概览
${volumes}

## 文件树导览
${sections}

## 当前动作
- 先看《设定/题材定位.md》
- 再看《大纲/大纲.md》
- 需要阅读时进入《正文/》
- 需要回看节奏时进入《追踪/》

## 文件统计
- 章节：${chapters.length}
- 设定卡：${worldCards.length}
- 适合先读的文件：大纲 / 设定 / 追踪
`;
}

function makeReadingGuideMarkdown(project: StoryBookMeta, chapters: EnhancedChapter[]) {
  return `# 阅读指引

1. 先从《大纲/大纲.md》看结构。
2. 再从《正文/第001章_*.md》进入正文。
3. 如果想找人物关系，切到《设定/》。
4. 如果想看更新状态，切到《追踪/》。

当前共有 ${chapters.length} 章。
`;
}

function makeGenreMarkdown(project: StoryBookMeta) {
  return `# 题材定位

## 题材
${project.genre}

## 卖点
- 女强主线
- 腹黑男主
- 权谋推进
- 轻喜与情感并行

## 一句话可读性
${project.premise ?? project.pitch}
`;
}

function makeRelationshipMarkdown(project: StoryBookMeta) {
  return `# 关系图

- 沈惊凰 ↔ 萧玄策：从试探到并肩
- 皇后 ↔ 沈惊凰：温柔刀与反制刀
- 太子 ↔ 萧玄策：皇权棋局里的正面冲突
- 沈惊凰 ↔ 皇子府暗卫：从混乱到流程化协作
`;
}

function makeCharacterMarkdown(name: string, role: string, points: string[]) {
  return `# ${name}

## 定位
${role}

## 关键特征
${points.map((point) => `- ${point}`).join("\n")}
`;
}

function makeWorldMarkdown(title: string, points: string[]) {
  return `# ${title}

${points.map((point) => `- ${point}`).join("\n")}
`;
}

function makeWorldCardMarkdown(title: string, meta: string, body: string, kindLabel: string) {
  return `# ${title}

## 类型
${kindLabel}

## 元信息
${meta}

## 摘要
${body}
`;
}

function makeOutlineOverviewMarkdown(project: StoryBookMeta, volumeEntries: [string, EnhancedChapter[]][]) {
  const blocks = volumeEntries
    .map(([volume, list]) => {
      const first = list[0];
      const last = list[list.length - 1];
      return `## ${volume}\n- 章节：${list.length}\n- 起点：${first?.title ?? "未定义"}\n- 终点：${last?.title ?? "未定义"}\n- 卷功能：${guessVolumeFunction(volume, list.length)}`;
    })
    .join("\n\n");
  return `# 全书大纲

${blocks}

## 结构提醒
- 章节文件已经拆成细纲与正文两个视图。
- 细纲用于写作决策，正文用于阅读确认。
- 这本书应该持续更新，而不是一次性写死。
`;
}

function makeVolumeMarkdown(volume: string, chapters: EnhancedChapter[]) {
  const scenes = chapters
    .slice(0, 5)
    .map((chapter) => `- ${chapter.title}：${chapter.summary ?? chapter.hook ?? chapter.scenes[0] ?? "待补充"}`)
    .join("\n");
  const hooks = chapters
    .filter((chapter) => chapter.hook)
    .slice(0, 5)
    .map((chapter) => `- ${chapter.title}：${chapter.hook}`)
    .join("\n");
  return `# ${volume}

## 卷功能
${guessVolumeFunction(volume, chapters.length)}

## 章节导图
${scenes}

## 钩子集
${hooks || "- 待补充"}
`;
}

function makeChapterOutlineMarkdown(index: number, chapter: EnhancedChapter) {
  const number = String(index).padStart(3, "0");
  return `# 第${number}章 ${chapter.title}

## 核心事件
${chapter.summary ?? chapter.hook ?? chapter.title}

## 章节定位
${chapter.focus ?? chapter.state}

## 场景拆分
${chapter.scenes.map((scene) => `- ${scene}`).join("\n")}

## 结尾钩子
${chapter.hook ?? "待补充"}
`;
}

function makeProseMarkdown(index: number, chapter: EnhancedChapter) {
  const number = String(index).padStart(3, "0");
  const body = (chapter.body?.length ? chapter.body : chapter.scenes).map((line) => `${line}`).join("\n\n");
  return `# 第${number}章 ${chapter.title}

> ${chapter.summary ?? chapter.hook ?? chapter.focus ?? chapter.state}

${body}
`;
}

function makeTrackingHooksMarkdown(chapters: EnhancedChapter[]) {
  const lines = chapters
    .filter((chapter) => chapter.hook)
    .slice(0, 12)
    .map((chapter, index) => `${String(index + 1).padStart(2, "0")}. ${chapter.title} - ${chapter.hook}`);
  return `# 伏笔追踪

${lines.join("\n")}
`;
}

function makeTimelineMarkdown(chapters: EnhancedChapter[]) {
  const volumes = [...groupBy(chapters, (chapter) => chapter.volume).entries()];
  const lines = volumes.map(([volume, list]) => {
    const first = list[0];
    const last = list[list.length - 1];
    return `- ${volume}：从 ${first?.title ?? "起点"} 到 ${last?.title ?? "终点"}，共 ${list.length} 章`;
  });
  return `# 时间线

${lines.join("\n")}
`;
}

function makeStatusMarkdown(project: StoryBookMeta, chapters: EnhancedChapter[]) {
  return `# 角色状态

- 女主：${project.leads?.split("；")[0] ?? "待补充"}
- 当前章节状态：${chapters[0]?.summary ?? "待补充"}
- 关系状态：${project.audience ?? "待补充"}
`;
}

function makeContextMarkdown(project: StoryBookMeta, chapters: EnhancedChapter[]) {
  return `# 上下文

## 当前写作焦点
${project.premise ?? project.pitch}

## 最近推进
- 章节数：${chapters.length}
- 当前阶段：${project.status}

## 下一步
- 补齐《大纲/细纲/》中的缺口
- 持续更新《追踪/》
`;
}

function makeBenchmarkReportMarkdown(project: StoryBookMeta) {
  return `# 拆文报告

## 可借鉴点
- 现代女强开局先解决生存。
- 腹黑男主负责权谋和情绪拉扯。
- 任务、宫廷、北境三段推进清晰。

## 本书适配
${project.premise ?? project.pitch}
`;
}

function makeBenchmarkPacingMarkdown(project: StoryBookMeta) {
  return `# 节奏

- 开局：高压生存 + 试探
- 中段：宫廷权谋 + 北境转场
- 后段：翻案 + 情感收束
`;
}

function makeBenchmarkEmotionMarkdown(project: StoryBookMeta) {
  return `# 情绪模块

- 女强爽感：先活下来，再赢。
- 暧昧张力：互相试探但不失控。
- 感人点：原主与女主的命运共振。
- 笑点：古代礼法与现代思维碰撞。
`;
}

function makePromptMarkdown(project: StoryBookMeta) {
  return `# 写作提示词

- 请用女特工视角推进第一个冲突。
- 请保持女主强，男主腹黑但不降智。
- 请每章给出一个明确钩子。
- 请把感情线埋在行动与对话里。
`;
}

function makeWorkflowMarkdown(project: StoryBookMeta) {
  return `# 工作流

1. 先看《概览/总览.md》
2. 再看《设定/题材定位.md》
3. 接着读《大纲/大纲.md》
4. 写作时回看《追踪/伏笔.md》
5. 阅读时打开《正文/》
`;
}

function guessVolumeFunction(volume: string, count: number) {
  if (volume.includes("误落")) return "穿越开局与试探立场";
  if (volume.includes("宫墙")) return "宫廷权谋与主线升级";
  if (volume.includes("北境")) return "战场推进与军政调查";
  if (volume.includes("皇城")) return "回京反扑与真相逼近";
  if (volume.includes("凤令")) return "终局翻案与情感收束";
  return `${count} 章的阶段推进`;
}

function fileNameForChapter(index: number, title: string) {
  return `第${String(index).padStart(3, "0")}章_${slug(title)}`;
}

function slug(value: string) {
  return value.replace(/\s+/g, "").replace(/[\/\\:*?"<>|]/g, "");
}
