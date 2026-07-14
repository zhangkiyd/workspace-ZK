import {
  Activity,
  ArrowLeft,
  Archive,
  BookOpenText,
  Check,
  ChevronRight,
  CircleDot,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderOpen,
  Gauge,
  Gamepad2,
  GitBranch,
  Globe2,
  GripVertical,
  Home,
  LayoutDashboard,
  LibraryBig,
  ListTree,
  Lock,
  Moon,
  PenLine,
  Plus,
  RadioTower,
  RefreshCw,
  Rocket,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  SunMedium,
  Terminal as TerminalIcon,
  Trash2,
  UploadCloud,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import uiConfig from "./configs/ui.json";
import {
  initialProjectChapters,
  initialProjects,
  initialProjectWorldCards,
  publishAdapters,
} from "./data/novel";
import type { AppScope, Chapter, Density, Project, PublishJob, Theme, ViewId, WorldCard } from "./domain";
import { usePersistentState } from "./hooks/usePersistentState";
import {
  buildPublishChapterBody,
  createPublishJob,
  getPublishChapterLabel,
  getPublishChapterTitle,
  getPublishableChapters,
  parsePublishMetadata,
  resolveStoryDocForSection,
} from "./publish-utils.mjs";

const views = [
  { id: "reader" as const, label: "阅读", icon: BookOpenText },
  { id: "plot" as const, label: "追踪", icon: GitBranch },
  { id: "outline" as const, label: "大纲", icon: ListTree },
  { id: "characters" as const, label: "设定", icon: UserRound },
  { id: "archive" as const, label: "档案", icon: Archive },
  { id: "publish" as const, label: "发布中心", icon: UploadCloud },
];

type StoryDocSection = "overview" | "archive" | "publish" | "setting" | "outline" | "prose" | "tracking" | "benchmark" | "reference";

type StoryFileDoc = {
  path: string;
  title: string;
  section: StoryDocSection;
  summary: string;
  markdown: string;
  bytes: number;
  updatedAt: string;
  order: number;
};

type StoryFileBook = {
  id: string;
  title: string;
  rootPath: string;
  active: boolean;
  docs: StoryFileDoc[];
  stats: {
    docCount: number;
    outlineCount: number;
    detailOutlineCount: number;
    archiveCount?: number;
    proseCount: number;
    settingCount: number;
    trackingCount: number;
    benchmarkCount: number;
    referenceCount: number;
  };
};

type StoryScanResponse = {
  rootPath?: string;
  activeBook?: string;
  books?: StoryFileBook[];
  scannedAt?: string;
  error?: string;
};

type StoryScanOptions = {
  preserveSelection?: boolean;
  silent?: boolean;
  preferredProjectId?: string;
};

type CodexSessionSummary = {
  id: string;
  threadName: string;
  updatedAt: string;
  cwd?: string;
};

type CodexBookSessionBinding = {
  key: string;
  cwd: string;
  label: string;
  sessionId: string;
  threadName: string;
  updatedAt: string;
  sessionCwd?: string;
  boundAt: string;
};

type CodexSessionsResponse = {
  sessions?: CodexSessionSummary[];
  binding?: CodexBookSessionBinding | null;
  latestForCwd?: CodexSessionSummary | null;
  error?: string;
};

type CodexSessionIndexResponse = {
  sessions?: CodexSessionSummary[];
  scannedAt?: string;
  error?: string;
};

type CodexSessionDeleteResponse = CodexSessionIndexResponse & {
  deleted?: {
    sessionId: string;
    sessionIds?: string[];
    deletedFiles: string[];
    removedIndexEntries: number;
  };
};

type CodexSessionRenameResponse = CodexSessionIndexResponse & {
  renamed?: {
    sessionId: string;
    threadName: string;
    updatedIndexEntries: number;
  };
};

type SkillRootSummary = {
  id: string;
  client: string;
  scope: string;
  path: string;
  exists: boolean;
  active: boolean;
  note: string;
  skillCount: number;
};

type SkillSummary = {
  name: string;
  folderName: string;
  description: string;
  rootId: string;
  rootPath: string;
  client: string;
  scope: string;
  path: string;
  relativePath: string;
  format: "SKILL.md-dir" | "*.skill.md";
  version?: string;
  mtime: string;
  bytes: number;
  duplicateCount: number;
  isDuplicate: boolean;
  active: boolean;
};

type SkillScanResponse = {
  roots?: SkillRootSummary[];
  skills?: SkillSummary[];
  stats?: {
    rootCount: number;
    existingRootCount: number;
    activeRootCount: number;
    skillCount: number;
    duplicateGroupCount: number;
    duplicateSkillCount: number;
  };
  scannedAt?: string;
  error?: string;
};

type SkillDetailResponse = {
  skill?: SkillSummary;
  markdown?: string;
  scannedAt?: string;
  error?: string;
};

type SkillDeleteResponse = SkillScanResponse & {
  deleted?: {
    rootId: string;
    skillPath: string;
    deletedPath: string;
    format: SkillSummary["format"];
  };
};

type CodexSessionPickerProps = {
  sessions: CodexSessionSummary[];
  selectedSessionId: string;
  onSelect: (sessionId: string) => void;
  query?: string;
  onQueryChange?: (value: string) => void;
  limit?: number;
};

type StoryDocTreeRow =
  | {
      id: string;
      label: string;
      level: number;
      kind: "folder";
      path: string;
    }
  | {
      id: string;
      label: string;
      level: number;
      kind: "file";
      path: string;
      doc: StoryFileDoc;
    };

type StoryDocViewMode = "raw" | "brace" | "graph";

type StoryBraceItem = {
  id: string;
  label: string;
  detail: string;
  depth: number;
};

type StoryBraceGroup = {
  id: string;
  title: string;
  path: string;
  summary: string;
  items: StoryBraceItem[];
};

type StoryGraphNode = {
  id: string;
  label: string;
  detail: string;
  kind: "doc" | "heading" | "item";
  sourcePath: string;
};

const storyDocSections: Array<{ id: StoryDocSection; label: string; root: string; blurb: string }> = [
  { id: "overview", label: "概览", root: "概览", blurb: "总览、阅读指引和项目说明。" },
  { id: "archive", label: "档案", root: "档案", blurb: "题材定位、写作规范、关系和项目规则。" },
  { id: "setting", label: "设定", root: "设定", blurb: "角色、势力、世界观和力量体系。" },
  { id: "outline", label: "大纲", root: "大纲", blurb: "全书大纲、卷纲、逐章细纲。" },
  { id: "prose", label: "正文", root: "正文", blurb: "按章拆分的正文文件。" },
  { id: "tracking", label: "追踪", root: "追踪", blurb: "伏笔、时间线、角色状态、上下文。" },
  { id: "benchmark", label: "对标", root: "对标", blurb: "拆文报告、节奏、情绪模块、写作规范。" },
  { id: "reference", label: "参考资料", root: "参考资料", blurb: "研究资料、流程说明和写作提示。" },
];

const storyRequiredFiles = [
  { label: "大纲", files: ["大纲/大纲.md", "大纲/卷纲_第X卷.md", "大纲/细纲_第XXX章.md"] },
  { label: "追踪", files: ["追踪/上下文.md", "追踪/伏笔.md", "追踪/时间线.md", "追踪/角色状态.md"] },
  { label: "档案", files: ["设定/题材定位.md", "设定/关系.md", "设定/写作规范.md"] },
  { label: "设定", files: ["设定/角色/{角色名}.md", "设定/世界观/背景设定.md", "设定/世界观/力量体系.md", "设定/势力/{势力名}.md"] },
  { label: "扩展", files: ["对标/{书名}/剧情/情绪模块.md", "对标/{书名}/剧情/节奏.md", "参考资料/{topic}.md"] },
];

const CODEX_SESSION_CHOICES_LIMIT = 16;
const CODEX_SESSION_PICKER_LIMIT = 12;

function App() {
  const [activeScope, setActiveScope] = usePersistentState<AppScope>("ks.novel.activeScope", "home");
  const [activeView, setActiveView] = usePersistentState<ViewId>("ks.novel.activeView", "overview");
  const [theme, setTheme] = usePersistentState<Theme>("ks.theme", uiConfig.defaultTheme as Theme);
  const [density, setDensity] = usePersistentState<Density>("ks.density", uiConfig.defaultDensity as Density);
  const [projects, setProjects] = usePersistentState<Project[]>("ks.projects", initialProjects);
  const [projectChapters, setProjectChapters] = usePersistentState<Record<string, Chapter[]>>(
    "ks.projectChapters",
    initialProjectChapters,
  );
  const [projectWorldCards, setProjectWorldCards] = usePersistentState<Record<string, WorldCard[]>>(
    "ks.projectWorldCards",
    initialProjectWorldCards,
  );
  const [publishJobs, setPublishJobs] = usePersistentState<PublishJob[]>("ks.publishJobs", []);
  const [selectedProject, setSelectedProject] = usePersistentState("ks.selectedProject", initialProjects[0].id);
  const [drafts, setDrafts] = usePersistentState<Record<string, string>>("ks.projectDrafts", {});
  const [storyRootPath, setStoryRootPath] = usePersistentState("ks.storyRootPath", ".");
  const [storyFileBooks, setStoryFileBooks] = usePersistentState<StoryFileBook[]>("ks.storyFileBooks", []);
  const [storyScannedAt, setStoryScannedAt] = usePersistentState("ks.storyScannedAt", "");
  const [storyRenderVersion, setStoryRenderVersion] = useState(0);
  const [storyScanStatus, setStoryScanStatus] = useState<"idle" | "checking" | "ok" | "error">(
    storyFileBooks.length > 0 ? "ok" : "idle",
  );
  const [storyScanMessage, setStoryScanMessage] = useState(
    storyFileBooks.length > 0 ? `已缓存 ${storyFileBooks.length} 本文件书目` : "未扫描",
  );

  const fileProjects = useMemo(() => storyFileBooks.map(storyBookToProject), [storyFileBooks]);
  const shelfProjects = useMemo(() => getVisibleShelfProjects(fileProjects, projects), [fileProjects, projects]);
  const currentStoryBook = storyFileBooks.find((item) => item.id === selectedProject);
  const currentProject = currentStoryBook
    ? storyBookToProject(currentStoryBook)
    : projects.find((item) => item.id === selectedProject) ?? projects[0];
  const chapters = currentStoryBook
    ? storyBookToChapters(currentStoryBook)
    : projectChapters[currentProject.id] ?? initialProjectChapters[currentProject.id] ?? [];
  const worldCards = currentStoryBook
    ? storyBookToWorldCards(currentStoryBook)
    : projectWorldCards[currentProject.id] ?? initialProjectWorldCards[currentProject.id] ?? [];
  const isBookView = views.some((view) => view.id === activeView);
  const activeBookView = isBookView ? activeView : "reader";
  const hideSideRail = activeScope === "novel";
  const isHomeEntryView =
    activeScope === "home" &&
    activeView !== "bookshelf" &&
    activeView !== "settings" &&
    activeView !== "codex-art" &&
    activeView !== "skill-manager";
  const terminalCwd =
    currentStoryBook?.rootPath ||
    currentProject.workspacePath ||
    storyRootPath;

  const scanStoryWorkspace = async (options: StoryScanOptions = {}) => {
    if (!options.silent) {
      setStoryScanStatus("checking");
      setStoryScanMessage("扫描 oh-story 书目目录中");
    }
    try {
      const response = await fetch("/api/story/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: storyRootPath }),
      });
      const payload = (await response.json()) as StoryScanResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "扫描失败");
      const nextBooks = payload.books ?? [];
      setStoryFileBooks(nextBooks);
      setStoryRenderVersion((version) => version + 1);
      setStoryScannedAt(new Date().toLocaleString("zh-CN", { hour12: false }));
      setStoryScanStatus(nextBooks.length > 0 ? "ok" : "idle");
      setStoryScanMessage(nextBooks.length > 0 ? `发现 ${nextBooks.length} 本文件书目` : "未发现 oh-story 书目目录");
      const preferredProjectId = options.preferredProjectId ?? selectedProject;
      const preferred = options.preserveSelection
        ? nextBooks.find((book) => book.id === preferredProjectId) ??
          nextBooks.find((book) => book.rootPath === currentStoryBook?.rootPath) ??
          nextBooks.find((book) => book.active) ??
          nextBooks[0]
        : nextBooks.find((book) => book.active) ?? nextBooks[0];
      if (preferred) setSelectedProject(preferred.id);
    } catch (error) {
      setStoryScanStatus("error");
      setStoryScanMessage(error instanceof Error ? error.message : "扫描失败");
    }
  };

  useEffect(() => {
    if (activeScope === "home" && activeView === "bookshelf") setActiveView("overview");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const phoenixProject = initialProjects.find((project) => project.id === "phoenix-shadow-order");
    if (!phoenixProject) return;
    setProjects((items) => {
      const existing = items.find((project) => project.id === phoenixProject.id);
      if (!existing) return [phoenixProject, ...items];
      return items.map((project) =>
        project.id === phoenixProject.id
          ? {
              ...project,
              status: phoenixProject.status,
              words: phoenixProject.words,
              progress: phoenixProject.progress,
              workspacePath: phoenixProject.workspacePath,
            }
          : project,
      );
    });
    setProjectChapters((items) =>
      items[phoenixProject.id] ? items : { ...items, [phoenixProject.id]: initialProjectChapters[phoenixProject.id] },
    );
    setProjectWorldCards((items) =>
      items[phoenixProject.id] ? items : { ...items, [phoenixProject.id]: initialProjectWorldCards[phoenixProject.id] },
    );
  }, [setProjectChapters, setProjectWorldCards, setProjects]);

  const openProject = (projectId: string) => {
    setSelectedProject(projectId);
    setActiveScope("novel");
    setActiveView("reader");
    void scanStoryWorkspace({ preserveSelection: true, silent: true, preferredProjectId: projectId });
  };

  useEffect(() => {
    if (activeScope === "novel") void scanStoryWorkspace({ preserveSelection: true, silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeScope !== "novel") return;
    const refreshVisibleBook = () => {
      if (document.visibilityState !== "visible") return;
      void scanStoryWorkspace({ preserveSelection: true, silent: true });
    };
    refreshVisibleBook();
    window.addEventListener("focus", refreshVisibleBook);
    document.addEventListener("visibilitychange", refreshVisibleBook);
    return () => {
      window.removeEventListener("focus", refreshVisibleBook);
      document.removeEventListener("visibilitychange", refreshVisibleBook);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScope, activeBookView, selectedProject, storyRootPath]);

  const returnHome = () => {
    setActiveScope("home");
    setActiveView("overview");
  };

  const openNovelShelf = () => {
    setActiveScope("home");
    setActiveView("bookshelf");
  };

  const openSettings = () => {
    setActiveScope("home");
    setActiveView("settings");
  };

  const openCodexArt = () => {
    setActiveScope("home");
    setActiveView("codex-art");
  };

  const openSkillManager = () => {
    setActiveScope("home");
    setActiveView("skill-manager");
  };

  const createProject = () => {
    const count = projects.length + 1;
    const next: Project = {
      id: `project-${Date.now()}`,
      title: `未命名作品 ${count}`,
      genre: "待分类",
      status: "档案期",
      words: 0,
      progress: 8,
      tags: ["新项目"],
      updated: "刚刚",
      pitch: "先记录核心设想，后续再补齐简介、标签和平台字段。",
    };
    setProjects((items) => [next, ...items]);
    setProjectChapters((items) => ({ ...items, [next.id]: [] }));
    setProjectWorldCards((items) => ({ ...items, [next.id]: [] }));
    setSelectedProject(next.id);
    setActiveScope("novel");
    setActiveView("archive");
  };

  const deleteProject = (projectId: string) => {
    if (projectId.startsWith("story-file:")) {
      if (storyFileBooks.length + projects.length <= 1) {
        window.alert("至少保留一本小说。你可以先新建一本，再删除这本。");
        return;
      }
      const nextStoryBooks = storyFileBooks.filter((item) => item.id !== projectId);
      setStoryFileBooks(nextStoryBooks);
      if (selectedProject === projectId) {
        setSelectedProject(nextStoryBooks[0]?.id ?? projects[0]?.id ?? "");
        setActiveScope("home");
        setActiveView("bookshelf");
      }
      return;
    }
    const target = projects.find((project) => project.id === projectId);
    if (!target) return;
    const remainingBookCount = projects.length - 1 + storyFileBooks.length;
    if (remainingBookCount <= 0) {
      window.alert("至少保留一本小说。你可以先新建一本，再删除这本。");
      return;
    }
    if (!window.confirm(`删除《${target.title}》？这会同时清掉这本书的本地草稿。`)) return;
    const nextProjects = projects.filter((project) => project.id !== projectId);
    setProjects(nextProjects);
    setProjectChapters((items) => {
      const copy = { ...items };
      delete copy[projectId];
      return copy;
    });
    setProjectWorldCards((items) => {
      const copy = { ...items };
      delete copy[projectId];
      return copy;
    });
    setDrafts((items) => {
      const copy = { ...items };
      delete copy[projectId];
      return copy;
    });
    if (selectedProject === projectId) {
      setSelectedProject(storyFileBooks[0]?.id ?? nextProjects[0]?.id ?? "");
      setActiveScope("home");
      setActiveView("bookshelf");
    }
  };

  const updateDraft = (value: string) => {
    setDrafts((items) => ({ ...items, [currentProject.id]: value }));
  };

  const updateProject = (nextProject: Project) => {
    setProjects((items) => items.map((item) => (item.id === nextProject.id ? nextProject : item)));
  };

  const addChapter = () => {
    const nextIndex = chapters.length + 1;
    const nextChapter: Chapter = {
      id: `c-${Date.now()}`,
      volume: "未归档卷",
      title: `新章节 ${nextIndex}`,
      state: "待规划",
      scenes: ["补充场景目标", "标记人物出场", "记录冲突与转折"],
      summary: "待 AI 更新本章概要。",
      body: ["这里会在 AI 写作后展示章节正文。"],
    };
    setProjectChapters((items) => ({
      ...items,
      [currentProject.id]: [...(items[currentProject.id] ?? []), nextChapter],
    }));
  };

  const deleteChapter = (chapterId: string) => {
    const target = chapters.find((chapter) => chapter.id === chapterId);
    if (!target) return;
    if (!window.confirm(`删除章节「${target.title}」？`)) return;
    setProjectChapters((items) => ({
      ...items,
      [currentProject.id]: (items[currentProject.id] ?? []).filter((chapter) => chapter.id !== chapterId),
    }));
  };

  const addWorldCard = () => {
    const nextIndex = worldCards.length + 1;
    const nextCard: WorldCard = {
      id: `w-${Date.now()}`,
      kind: "rule",
      title: `设定条目 ${nextIndex}`,
      meta: "世界观 / 待补充",
      body: "记录规则、限制、例外和它会影响到的章节。",
    };
    setProjectWorldCards((items) => ({
      ...items,
      [currentProject.id]: [...(items[currentProject.id] ?? []), nextCard],
    }));
  };

  const deleteWorldCard = (cardId: string) => {
    const target = worldCards.find((card) => card.id === cardId);
    if (!target) return;
    if (!window.confirm(`删除「${target.title}」？`)) return;
    setProjectWorldCards((items) => ({
      ...items,
      [currentProject.id]: (items[currentProject.id] ?? []).filter((card) => card.id !== cardId),
    }));
  };

  const queuePublishJob = (adapterId: string, chapterId: string) => {
    const targetChapter = chapters.find((chapter) => chapter.id === chapterId);
    if (!targetChapter) return;
    setPublishJobs((items) => [
      createPublishJob({
        adapterId,
        projectId: currentProject.id,
        chapterId: targetChapter.id,
      }),
      ...items,
    ]);
  };

  const deletePublishJob = (jobId: string) => {
    setPublishJobs((items) => items.filter((job) => job.id !== jobId));
  };

  const moveChapter = (id: string, direction: -1 | 1) => {
    setProjectChapters((items) => {
      const current = [...(items[currentProject.id] ?? [])];
      const index = current.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return items;
      [current[index], current[target]] = [current[target], current[index]];
      return { ...items, [currentProject.id]: current };
    });
  };

  return (
    <main className={`app-shell theme-${theme} density-${density} ${hideSideRail ? "book-detail-shell" : ""}`}>
      {!hideSideRail && <aside className="side-rail" aria-label="workspace-ZK 导航">
        <div className="brand-block">
          <div className="brand-mark">知</div>
          <div>
            <p className="eyebrow">{uiConfig.workspaceName}</p>
            <h1>本地 AI 工作台</h1>
          </div>
        </div>

        <div className="module-switch">
          <button
            className={`module-card ${isHomeEntryView ? "active" : ""}`}
            onClick={returnHome}
            type="button"
          >
            <Home size={18} />
            <span>
              <strong>主页入口</strong>
              <small>模块卡片</small>
            </span>
          </button>
          <button
            className={`module-card ${activeView === "bookshelf" ? "active" : ""}`}
            onClick={openNovelShelf}
            type="button"
          >
            <BookOpenText size={18} />
            <span>
              <strong>小说管理</strong>
              <small>书架入口</small>
            </span>
          </button>
          <button
            className={`module-card ${activeView === "settings" ? "active" : ""}`}
            onClick={openSettings}
            type="button"
          >
            <Settings2 size={18} />
            <span>
              <strong>全局配置</strong>
              <small>C-Switch / 页面设置</small>
            </span>
          </button>
          <button
            className={`module-card ${activeView === "codex-art" ? "active" : ""}`}
            onClick={openCodexArt}
            type="button"
          >
            <TerminalIcon size={18} />
            <span>
              <strong>Codex 会话管理</strong>
              <small>session / resume</small>
            </span>
          </button>
          <button
            className={`module-card ${activeView === "skill-manager" ? "active" : ""}`}
            onClick={openSkillManager}
            type="button"
          >
            <Sparkles size={18} />
            <span>
              <strong>Skill 管理</strong>
              <small>全局 / 项目来源</small>
            </span>
          </button>
        </div>

        <div className="side-note">
          <ShieldCheck size={18} />
          <div>
            <strong>Local-first</strong>
            <span>Session、Skill 与配置只在本机读取</span>
          </div>
        </div>
      </aside>}

      <section className="workspace">
        {activeScope !== "novel" && (
          <header className="top-bar">
            <div className="search-box">
              <Search size={17} />
              <span>搜索 Session、Skill、配置与扩展模块</span>
            </div>

            <button
              className="config-picker"
              onClick={openSettings}
              type="button"
            >
              <Settings2 size={16} />
              <span>配置设置</span>
            </button>

            <div className="top-actions">
              <IconButton title="切换明暗" onClick={() => setTheme(theme === "paper" ? "night" : "paper")}>
                {theme === "paper" ? <Moon size={17} /> : <SunMedium size={17} />}
              </IconButton>
              <IconButton
                title="切换密度"
                onClick={() => setDensity(density === "comfortable" ? "compact" : "comfortable")}
              >
                <Gauge size={17} />
              </IconButton>
            </div>
          </header>
        )}

        <div className="content-grid single-column">
          <section className="page-surface">
            {activeScope === "novel" && (
              <div className="book-workbench-stack" data-testid="book-workbench-bar">
                <div className="book-nav-card">
                  <button className="book-workbench-back" onClick={openNovelShelf} type="button">
                    <ArrowLeft size={16} />
                    返回书架
                  </button>
                  <nav className="book-workbench-nav" data-testid="book-workbench-nav" aria-label="书内模块切换">
                    {views.map((view) => {
                      const Icon = view.icon;
                      return (
                        <button
                          className={activeBookView === view.id ? "active" : ""}
                          key={view.id}
                          onClick={() => setActiveView(view.id)}
                          type="button"
                        >
                          <Icon size={16} />
                          <span>{view.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>
                <div className="book-session-card">
                  <BookSessionMini
                    currentProject={currentProject}
                    cwd={terminalCwd}
                    refreshBook={() => void scanStoryWorkspace({ preserveSelection: true })}
                    refreshDisabled={storyScanStatus === "checking"}
                    refreshTitle={storyScanMessage}
                  />
                </div>
              </div>
            )}
            {isHomeEntryView && (
              <HomeEntryView
                projectCount={shelfProjects.length}
                fileBookCount={storyFileBooks.length}
                markdownCount={storyFileBooks.reduce((count, book) => count + book.stats.docCount, 0)}
                openNovelShelf={openNovelShelf}
                openSettings={openSettings}
                openCodexArt={openCodexArt}
                openSkillManager={openSkillManager}
              />
            )}
            {activeScope === "home" && activeView === "bookshelf" && (
              <NovelShelf
                projects={shelfProjects}
                selectedProject={selectedProject}
                openProject={openProject}
                returnHome={returnHome}
                createProject={createProject}
                deleteProject={deleteProject}
                storyRootPath={storyRootPath}
                setStoryRootPath={setStoryRootPath}
                scanStoryWorkspace={scanStoryWorkspace}
                storyScanStatus={storyScanStatus}
                storyScanMessage={storyScanMessage}
                storyScannedAt={storyScannedAt}
                storyFileBooks={storyFileBooks}
              />
            )}
            {activeScope === "home" && activeView === "settings" && (
              <SettingsView
                returnHome={returnHome}
              />
            )}
            {activeScope === "home" && activeView === "codex-art" && <CodexArtManagerView returnHome={returnHome} />}
            {activeScope === "home" && activeView === "skill-manager" && <SkillManagerView returnHome={returnHome} />}
            {activeScope === "novel" && activeBookView === "reader" && (
              <ReaderView
                key={`${currentProject.id}-${storyRenderVersion}`}
                currentProject={currentProject}
                chapters={chapters}
                storyBook={currentStoryBook}
                theme={theme}
                density={density}
                toggleTheme={() => setTheme(theme === "paper" ? "night" : "paper")}
                toggleDensity={() => setDensity(density === "comfortable" ? "compact" : "comfortable")}
              />
            )}
            {activeScope === "novel" && activeBookView === "plot" && (
              <PlotLineView currentProject={currentProject} chapters={chapters} storyBook={currentStoryBook} />
            )}
            {activeScope === "novel" && activeBookView === "archive" && (
              <ArchiveView currentProject={currentProject} updateProject={updateProject} storyBook={currentStoryBook} />
            )}
            {activeScope === "novel" && activeBookView === "outline" && (
              <Outline
                currentProject={currentProject}
                chapters={chapters}
                moveChapter={moveChapter}
                addChapter={addChapter}
                deleteChapter={deleteChapter}
                storyBook={currentStoryBook}
              />
            )}
            {activeScope === "novel" && activeBookView === "characters" && (
              <CharacterView
                currentProject={currentProject}
                worldCards={worldCards}
                addWorldCard={addWorldCard}
                deleteWorldCard={deleteWorldCard}
                storyBook={currentStoryBook}
              />
            )}
            {activeScope === "novel" && activeBookView === "publish" && (
              <PublishView
                publishJobs={publishJobs}
                queuePublishJob={queuePublishJob}
                deletePublishJob={deletePublishJob}
                storyBook={currentStoryBook}
                chapters={chapters}
              />
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function IconButton({ children, title, onClick }: { children: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button className="icon-button" title={title} aria-label={title} onClick={onClick} type="button">
      {children}
    </button>
  );
}

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

function BookSessionMini({
  currentProject,
  cwd,
  refreshBook,
  refreshDisabled,
  refreshTitle,
}: {
  currentProject: Project;
  cwd: string;
  refreshBook: () => void;
  refreshDisabled: boolean;
  refreshTitle: string;
}) {
  const [panelStatus, setPanelStatus] = useState("读取会话");
  const [codexSessions, setCodexSessions] = useState<CodexSessionSummary[]>([]);
  const [codexBinding, setCodexBinding] = useState<CodexBookSessionBinding | null>(null);
  const [selectedCodexSessionId, setSelectedCodexSessionId] = useState("");
  const [codexSessionQuery, setCodexSessionQuery] = useState("");
  const [codexPathFilter, setCodexPathFilter] = useState("");
  const loadCodexSessions = async (options: { silent?: boolean; mode?: "initial" | "refresh" } = {}) => {
    if (!options.silent) setPanelStatus(options.mode === "refresh" ? "正在刷新 Codex 会话" : "读取会话");
    try {
      const bindingResponse = await fetch("/api/story/codex/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, label: currentProject.title }),
      });
      const [payload, allResponse] = await Promise.all([
        bindingResponse.json() as Promise<CodexSessionsResponse>,
        fetch("/api/codex/sessions").then((response) => response.json() as Promise<CodexSessionIndexResponse>),
      ]);
      if (payload.error) throw new Error(payload.error);
      if (allResponse.error) throw new Error(allResponse.error);
      const sessions = allResponse.sessions ?? payload.sessions ?? [];
      const binding = payload.binding ?? null;
      setCodexSessions(sessions);
      setCodexBinding(binding);
      setSelectedCodexSessionId((current) => current || binding?.sessionId || payload.latestForCwd?.id || sessions[0]?.id || "");
      if (!options.silent) {
        if (options.mode === "refresh") {
          setPanelStatus(
            `刷新成功：${sessions.length} 个可绑定 session · ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`,
          );
        } else {
          setPanelStatus(
            binding
              ? "已绑定 session"
              : sessions.length > 0
                ? "请选择 session"
                : "没有发现 session",
          );
        }
      }
      return { ...payload, sessions };
    } catch (error) {
      if (!options.silent) setPanelStatus(error instanceof Error ? error.message : "读取 Codex 会话失败");
      return null;
    }
  };

  const bindCodexSession = async (sessionId: string, successStatus = "已绑定 session") => {
    if (!sessionId) {
      setPanelStatus("先选择一个 Codex session");
      return;
    }
    try {
      const response = await fetch("/api/story/codex/bind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, label: currentProject.title, sessionId }),
      });
      const payload = (await response.json()) as CodexSessionsResponse;
      if (payload.error) throw new Error(payload.error);
      setCodexBinding(payload.binding ?? null);
      setSelectedCodexSessionId(sessionId);
      setPanelStatus(successStatus);
      return payload.binding ?? null;
    } catch (error) {
      setPanelStatus(error instanceof Error ? error.message : "绑定失败");
      return null;
    }
  };

  const bindSelectedCodexSession = async () => {
    await bindCodexSession(selectedCodexSessionId || codexSessionQuery.trim());
  };

  const pathOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const session of codexSessions) {
      const label = getCodexSessionPathLabel(session);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
  }, [codexSessions]);
  const pathFilteredSessions = useMemo(
    () =>
      codexPathFilter
        ? codexSessions.filter((session) => getCodexSessionPathLabel(session) === codexPathFilter)
        : codexSessions,
    [codexPathFilter, codexSessions],
  );
  const visibleCodexSessions = useMemo(
    () => pathFilteredSessions.filter((session) => matchesCodexSessionQuery(session, codexSessionQuery)),
    [codexSessionQuery, pathFilteredSessions],
  );

  const terminalCommand = codexBinding ? `codex resume -C ${shellQuote(cwd)} ${shellQuote(codexBinding.sessionId)}` : "";

  const openExternalTerminal = async () => {
    if (!codexBinding || !terminalCommand) {
      setPanelStatus("先绑定 Codex session id，再恢复到 Terminal");
      return;
    }
    try {
      const response = await fetch("/api/story/terminal/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, command: terminalCommand }),
      });
      const payload = (await response.json()) as { error?: string };
      if (payload.error) throw new Error(payload.error);
      setPanelStatus(codexBinding ? "已弹出 Terminal 并恢复 Codex" : "已弹出 Terminal 并启动 Codex");
    } catch (error) {
      setPanelStatus(error instanceof Error ? error.message : "弹出 Terminal 失败");
    }
  };

  useEffect(() => {
    void loadCodexSessions();
  }, [currentProject.title, cwd]);

  const selectedCodexSession = codexSessions.find((session) => session.id === selectedCodexSessionId);
  const boundCodexSession = codexBinding
    ? codexSessions.find((session) => session.id === codexBinding.sessionId) ?? null
    : null;
  const boundTitle = boundCodexSession?.threadName ?? codexBinding?.threadName ?? "还没有绑定 Codex session";
  const boundId = codexBinding?.sessionId ?? "";

  return (
    <div className="book-session-mini" aria-label="Codex 会话恢复">
      <div className="book-workbench-meta">
        <strong>{currentProject.title}</strong>
        <span>{boundId ? `已绑定 ${boundId}` : boundTitle}</span>
      </div>

      <div className="book-session-controls">
        <label className="book-session-search">
          <Search size={14} />
          <input
            value={codexSessionQuery}
            onChange={(event) => setCodexSessionQuery(event.target.value)}
            placeholder="标题 / 路径 / session id"
          />
        </label>
        <div>
          <select
            aria-label="按工作路径筛选 Codex session"
            className="codex-path-filter"
            value={codexPathFilter}
            onChange={(event) => {
              setCodexPathFilter(event.target.value);
              setSelectedCodexSessionId("");
            }}
          >
            <option value="">全部路径 ({codexSessions.length})</option>
            {pathOptions.map(([pathLabel, count]) => (
              <option key={pathLabel} value={pathLabel}>
                {pathLabel} ({count})
              </option>
            ))}
          </select>
        </div>
        <CodexSessionPicker
          sessions={visibleCodexSessions}
          selectedSessionId={selectedCodexSessionId}
          onSelect={setSelectedCodexSessionId}
          limit={CODEX_SESSION_CHOICES_LIMIT}
        />
      </div>

      <div className="book-session-actions">
        <button
          className="ghost-action compact"
          disabled={!selectedCodexSessionId && !codexSessionQuery.trim()}
          onClick={bindSelectedCodexSession}
          type="button"
        >
          绑定 ID
        </button>
        <button className="ghost-action compact" onClick={() => void loadCodexSessions({ mode: "refresh" })} type="button">
          <RefreshCw size={14} />
          会话
        </button>
        <button
          className="ghost-action compact"
          aria-label="刷新本书"
          disabled={refreshDisabled}
          onClick={refreshBook}
          title={refreshTitle}
          type="button"
        >
          <RefreshCw size={14} />
          本书
        </button>
        <button className="primary-action compact" disabled={!codexBinding} onClick={openExternalTerminal} type="button">
          <TerminalIcon size={14} />
          恢复到 Terminal
        </button>
      </div>

      <p className="prompt-session-status" data-testid="story-session-refresh-status" role="status" aria-live="polite">
        <CircleDot size={13} />
        {selectedCodexSession ? `${selectedCodexSession.threadName} · ${panelStatus}` : panelStatus}
      </p>
    </div>
  );
}

function StoryMarkdownExplorer({
  storyBook,
  initialSection,
  eyebrow,
  title,
  description,
  returnHome,
}: {
  storyBook: StoryFileBook;
  initialSection: StoryDocSection;
  eyebrow: string;
  title: string;
  description: string;
  returnHome?: () => void;
}) {
  const [activeSection, setActiveSection] = useState<StoryDocSection>(initialSection);
  const docsForSection = useMemo(
    () => storyBook.docs.filter((doc) => doc.section === activeSection),
    [activeSection, storyBook.docs],
  );
  const treeRows = useMemo(() => buildStoryDocTree(docsForSection), [docsForSection]);
  const [selectedPath, setSelectedPath] = useState(docsForSection[0]?.path ?? "");
  const [collapsedStoryTreeFolders, setCollapsedStoryTreeFolders] = useState<Set<string>>(() => new Set());
  const visibleTreeRows = useMemo(
    () => treeRows.filter((row) => !isStoryTreeRowHidden(row, collapsedStoryTreeFolders)),
    [collapsedStoryTreeFolders, treeRows],
  );

  const toggleStoryTreeFolder = (folderPath: string) => {
    setCollapsedStoryTreeFolders((current) => {
      const next = new Set(current);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  useEffect(() => {
    setSelectedPath(docsForSection[0]?.path ?? "");
  }, [activeSection, storyBook.id]);

  useEffect(() => {
    setCollapsedStoryTreeFolders(new Set());
  }, [activeSection, storyBook.id]);

  const selectedDoc = resolveStoryDocForSection(storyBook.docs, activeSection, selectedPath);
  const latestUpdated = storyBook.docs
    .map((doc) => new Date(doc.updatedAt).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[0];

  return (
    <>
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        action={
          returnHome ? (
            <button className="ghost-action" onClick={returnHome} type="button">
              <ArrowLeft size={16} />
              书架
            </button>
          ) : undefined
        }
      />

      <div className="story-file-status">
        <article>
          <span>书目路径</span>
          <strong>{storyBook.rootPath}</strong>
        </article>
        <article>
          <span>Markdown</span>
          <strong>{storyBook.stats.docCount} 个文件</strong>
        </article>
        <article>
          <span>真实 Markdown</span>
          <strong>{storyBook.stats.outlineCount} 个大纲 / {storyBook.stats.detailOutlineCount} 个细纲</strong>
        </article>
        <article>
          <span>最近更新</span>
          <strong>{latestUpdated ? new Date(latestUpdated).toLocaleString("zh-CN", { hour12: false }) : "未知"}</strong>
        </article>
      </div>

      <div className="story-md-layout">
        <aside className="story-md-list">
          <div className="section-title">
            <div>
              <h3>{storyDocSections.find((section) => section.id === activeSection)?.label}</h3>
              <p>{storyDocSections.find((section) => section.id === activeSection)?.blurb}</p>
            </div>
            <span className="status-pill">{docsForSection.length} 个</span>
          </div>
          {docsForSection.length === 0 ? (
            <div className="empty-state compact">
              <FolderOpen size={20} />
              <strong>没有文件</strong>
              <p>当前书目还没有生成这个分类的 Markdown。</p>
            </div>
          ) : (
            <div className="story-md-tree" aria-label="文件树">
              <p className="tree-caption">文件树</p>
              {visibleTreeRows.map((row) =>
                row.kind === "folder" ? (
                  <button
                    aria-expanded={!collapsedStoryTreeFolders.has(row.path)}
                    className={`story-tree-row folder ${collapsedStoryTreeFolders.has(row.path) ? "collapsed" : ""}`}
                    key={row.id}
                    onClick={() => toggleStoryTreeFolder(row.path)}
                    style={{ "--level": row.level } as React.CSSProperties}
                    type="button"
                  >
                    <ChevronRight className="story-tree-toggle" size={14} />
                    <FolderOpen size={15} />
                    <strong>{row.label}</strong>
                  </button>
                ) : (
                  <button
                    className={`story-tree-row file ${selectedDoc?.path === row.doc?.path ? "active" : ""}`}
                    key={row.id}
                    onClick={() => setSelectedPath(row.doc.path)}
                    style={{ "--level": row.level } as React.CSSProperties}
                    type="button"
                  >
                    <FileText size={15} />
                    <span>
                      <strong>{row.doc.title ?? row.label}</strong>
                      <small>{row.doc.path}</small>
                    </span>
                  </button>
                ),
              )}
            </div>
          )}
        </aside>

        <article className="story-md-preview">
          {selectedDoc ? (
            <>
              <div className="story-md-head">
                <div>
                  <p className="eyebrow">{selectedDoc.section}</p>
                  <h3>{selectedDoc.title}</h3>
                  <span>{selectedDoc.path}</span>
                </div>
                <div>
                  <span>{formatBytes(selectedDoc.bytes)}</span>
                  <span>{new Date(selectedDoc.updatedAt).toLocaleString("zh-CN", { hour12: false })}</span>
                </div>
              </div>
              <MarkdownPreview markdown={selectedDoc.markdown} />
            </>
          ) : (
            <div className="empty-state">
              <FileText size={22} />
              <strong>没有可预览文件</strong>
              <p>扫描书目后会在这里显示 Markdown 内容。</p>
            </div>
          )}
        </article>
      </div>
    </>
  );
}

function buildStoryDocTree(docs: StoryFileDoc[]): StoryDocTreeRow[] {
  const rows: StoryDocTreeRow[] = [];
  const seenFolders = new Set<string>();
  for (const doc of docs) {
    const parts = doc.path.split("/");
    const fileName = parts.pop() ?? doc.path;
    let current = "";
    parts.forEach((part, index) => {
      current = current ? `${current}/${part}` : part;
      if (seenFolders.has(current)) return;
      seenFolders.add(current);
      rows.push({
        id: `folder:${current}`,
        label: part,
        level: index,
        kind: "folder",
        path: current,
      });
    });
    rows.push({
      id: `file:${doc.path}`,
      label: fileName,
      level: parts.length,
      kind: "file",
      path: doc.path,
      doc,
    });
  }
  return rows;
}

function isStoryTreeRowHidden(row: StoryDocTreeRow, collapsedStoryTreeFolders: Set<string>) {
  for (const folderPath of collapsedStoryTreeFolders) {
    const childPrefix = `${folderPath}/`;
    if (row.kind === "folder" && row.path !== folderPath && row.path.startsWith(childPrefix)) return true;
    if (row.kind === "file" && row.path.startsWith(childPrefix)) return true;
  }
  return false;
}

function buildStoryBraceGroups(docs: StoryFileDoc[]): StoryBraceGroup[] {
  return docs.slice(0, 80).map((doc) => ({
    id: `brace:${doc.path}`,
    title: doc.title,
    path: doc.path,
    summary: doc.summary,
    items: extractStoryBraceItems(doc),
  }));
}

function extractStoryBraceItems(doc: StoryFileDoc): StoryBraceItem[] {
  const items: StoryBraceItem[] = [];
  let activeHeading = "";
  doc.markdown.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line === "---" || line.startsWith("<!--")) return;
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      activeHeading = heading[2].trim();
      items.push({
        id: `${doc.path}:h:${index}`,
        label: activeHeading,
        detail: "标题",
        depth: Math.max(0, heading[1].length - 1),
      });
      return;
    }
    const bullet = line.match(/^(\s*)[-*]\s+(.+)$/);
    if (bullet) {
      const text = bullet[2].trim();
      const [label, detail] = splitStoryLine(text);
      items.push({
        id: `${doc.path}:b:${index}`,
        label,
        detail: detail || activeHeading || doc.path,
        depth: Math.min(5, Math.floor((rawLine.length - rawLine.trimStart().length) / 2) + 1),
      });
      return;
    }
    const ordered = line.match(/^\d+[.、]\s*(.+)$/);
    if (ordered) {
      const [label, detail] = splitStoryLine(ordered[1].trim());
      items.push({
        id: `${doc.path}:o:${index}`,
        label,
        detail: detail || activeHeading || doc.path,
        depth: 1,
      });
      return;
    }
    if (line.startsWith("|") && !/^\|?\s*[-:]+\s*\|/.test(line)) {
      const cells = line
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean);
      if (cells.length >= 2 && !cells.every((cell) => /^[-:]+$/.test(cell))) {
        items.push({
          id: `${doc.path}:t:${index}`,
          label: cells.slice(0, 2).join(" -> "),
          detail: cells.slice(2).join(" / ") || "表格记录",
          depth: 1,
        });
      }
    }
  });
  return items.slice(0, 48);
}

function splitStoryLine(text: string) {
  const clean = text.replace(/\*\*/g, "").trim();
  const separators = ["：", ":", "——", "—", "→"];
  for (const separator of separators) {
    const index = clean.indexOf(separator);
    if (index > 0) return [clean.slice(0, index).trim(), clean.slice(index + separator.length).trim()];
  }
  return [clean.slice(0, 80), clean.length > 80 ? clean.slice(80) : ""];
}

function buildStoryGraphNodes(docs: StoryFileDoc[]): StoryGraphNode[] {
  const nodes: StoryGraphNode[] = [];
  docs.slice(0, 60).forEach((doc) => {
    nodes.push({
      id: `doc:${doc.path}`,
      label: doc.title,
      detail: doc.path,
      kind: "doc",
      sourcePath: doc.path,
    });
    extractStoryBraceItems(doc)
      .filter((item) => item.depth <= 2)
      .slice(0, 6)
      .forEach((item) => {
        nodes.push({
          id: `node:${item.id}`,
          label: item.label,
          detail: item.detail,
          kind: item.depth === 0 ? "heading" : "item",
          sourcePath: doc.path,
        });
      });
  });
  return nodes.slice(0, 140);
}

function StoryBraceTree({
  groups,
  selectedPath,
  onSelectPath,
}: {
  groups: StoryBraceGroup[];
  selectedPath: string;
  onSelectPath: (path: string) => void;
}) {
  if (groups.length === 0) {
    return (
      <div className="empty-state compact">
        <ListTree size={20} />
        <strong>暂无结构</strong>
        <p>这个分类还没有可解析的 Markdown 条目。</p>
      </div>
    );
  }

  return (
    <div className="brace-tree">
      {groups.map((group) => (
        <section className={`brace-group ${selectedPath === group.path ? "active" : ""}`} key={group.id}>
          <button className="brace-title" onClick={() => onSelectPath(group.path)} type="button">
            <span>{group.title}</span>
            <small>{group.path}</small>
          </button>
          <div className="brace-body">
            <p>{group.summary}</p>
            {group.items.length === 0 ? (
              <span className="brace-empty">暂无可抽取条目，查看原文。</span>
            ) : (
              group.items.map((item) => (
                <div className="brace-row" key={item.id} style={{ "--depth": item.depth } as React.CSSProperties}>
                  <span className="brace-mark">{"{"}</span>
                  <strong>{item.label}</strong>
                  {item.detail && <em>{item.detail}</em>}
                </div>
              ))
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function StoryKnowledgeGraph({
  nodes,
  selectedPath,
  onSelectPath,
}: {
  nodes: StoryGraphNode[];
  selectedPath: string;
  onSelectPath: (path: string) => void;
}) {
  if (nodes.length === 0) {
    return (
      <div className="empty-state compact">
        <GitBranch size={20} />
        <strong>暂无图谱节点</strong>
        <p>生成大纲、关系或追踪文件后会自动形成节点。</p>
      </div>
    );
  }

  return (
    <div className="knowledge-graph">
      {nodes.map((node, index) => (
        <button
          className={`graph-node ${node.kind} ${node.sourcePath === selectedPath ? "active" : ""}`}
          key={node.id}
          onClick={() => onSelectPath(node.sourcePath)}
          style={{ "--index": index % 12 } as React.CSSProperties}
          type="button"
        >
          <span>{node.kind === "doc" ? "文件" : node.kind === "heading" ? "标题" : "条目"}</span>
          <strong>{node.label}</strong>
          <small>{node.detail}</small>
        </button>
      ))}
    </div>
  );
}

function storyContractPattern(template: string) {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^${escaped
      .replace(/X/g, ".+")
      .replace(/\\\{[^}]+\\\}/g, ".+")
      .replace(/第\.\+\.\+\.\+章/g, "第\\d+章")}$`,
  );
}

function MarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  return (
    <div className="markdown-preview">
      {lines.map((line, index) => {
        const key = `${index}-${line.slice(0, 24)}`;
        if (!line.trim()) return <br key={key} />;
        if (line.startsWith("### ")) return <h5 key={key}>{line.slice(4)}</h5>;
        if (line.startsWith("## ")) return <h4 key={key}>{line.slice(3)}</h4>;
        if (line.startsWith("# ")) return <h3 key={key}>{line.slice(2)}</h3>;
        if (/^[-*]\s+/.test(line)) return <p className="md-bullet" key={key}>{line.replace(/^[-*]\s+/, "")}</p>;
        if (/^\d+\.\s+/.test(line)) return <p className="md-bullet" key={key}>{line}</p>;
        if (line.startsWith(">")) return <blockquote key={key}>{line.replace(/^>\s?/, "")}</blockquote>;
        return <p key={key}>{line}</p>;
      })}
    </div>
  );
}

function storyBookToProject(book: StoryFileBook): Project {
  const overview =
    book.docs.find((doc) => doc.path === "概览/总览.md") ??
    book.docs.find((doc) => doc.path === "设定/题材定位.md") ??
    book.docs[0];
  const proseWords = book.docs
    .filter((doc) => doc.section === "prose")
    .reduce((count, doc) => count + countCjkWords(doc.markdown), 0);
  const latestUpdated = book.docs
    .map((doc) => new Date(doc.updatedAt).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[0];

  return {
    id: book.id,
    title: book.title,
    genre: inferGenreFromDocs(book.docs),
    status: book.active ? "当前书目" : "文件书目",
    words: proseWords,
    progress: book.stats.detailOutlineCount > 0 ? Math.min(96, 20 + book.stats.detailOutlineCount * 3) : 12,
    tags: ["oh-story", "Markdown", `${book.stats.docCount} 文件`],
    updated: latestUpdated ? new Date(latestUpdated).toLocaleDateString("zh-CN") : "未知",
    pitch: overview?.summary ?? "扫描到的 oh-story 文件书目。",
    premise: overview?.summary,
    workspacePath: book.rootPath,
  };
}

function getVisibleShelfProjects(fileProjects: Project[], localProjects: Project[]) {
  const fileProjectKeys = new Set(fileProjects.flatMap(getProjectDedupKeys));
  const visibleLocalProjects = localProjects.filter((project) => {
    const projectKeys = getProjectDedupKeys(project);
    return projectKeys.every((key) => !fileProjectKeys.has(key));
  });
  return [...fileProjects, ...visibleLocalProjects];
}

function getProjectDedupKeys(project: Project) {
  const keys = [`title:${normalizeProjectDedupKey(project.title)}`];
  if (project.workspacePath) keys.push(`path:${normalizeProjectPathKey(project.workspacePath)}`);
  return keys;
}

function normalizeProjectDedupKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeProjectPathKey(value: string) {
  return value.trim().replace(/\/+$/, "").toLowerCase();
}

function storyBookToChapters(book: StoryFileBook): Chapter[] {
  const proseDocs = book.docs.filter((doc) => doc.section === "prose");
  const outlineDocs = book.docs.filter((doc) => doc.section === "outline" && /细纲/.test(doc.path));
  const sourceDocs = proseDocs.length ? proseDocs : outlineDocs;
  return sourceDocs.map((doc, index) => ({
    id: `${book.id}:${doc.path}`,
    volume: doc.section === "prose" ? "正文" : "细纲",
    title: doc.title,
    scenes: extractMarkdownBullets(doc.markdown).slice(0, 5),
    state: doc.section === "prose" ? "可扩写" : "结构中",
    summary: doc.summary,
    focus: doc.path,
    hook: extractHookLine(doc.markdown),
    body: markdownToReaderParagraphs(doc.markdown),
  }));
}

function markdownToReaderParagraphs(markdown: string) {
  const withoutFrontmatter = markdown.replace(/^---[\s\S]*?---\s*/, "");
  return withoutFrontmatter
    .split(/\n{2,}/)
    .map((block) =>
      block
        .replace(/^#{1,6}\s+.+$/gm, "")
        .replace(/^>\s?/gm, "")
        .replace(/^\s*[-*]\s+/gm, "")
        .replace(/^<!--[\s\S]*?-->$/gm, "")
        .trim(),
    )
    .filter(Boolean);
}

function storyBookToWorldCards(book: StoryFileBook): WorldCard[] {
  return book.docs
    .filter((doc) => doc.section === "setting")
    .map((doc) => ({
      id: `${book.id}:${doc.path}`,
      kind: inferWorldKind(doc.path),
      title: doc.title,
      meta: doc.path,
      body: doc.summary,
    }));
}

function inferWorldKind(pathValue: string): WorldCard["kind"] {
  if (pathValue.includes("/角色/")) return "character";
  if (pathValue.includes("/势力/")) return "faction";
  if (pathValue.includes("时间线")) return "timeline";
  return "rule";
}

function inferGenreFromDocs(docs: StoryFileDoc[]) {
  const source = docs.find((doc) => doc.path === "设定/题材定位.md")?.markdown ?? "";
  const genreLine = source.match(/(?:题材|类型|主类型)[:：]\s*(.+)/)?.[1]?.trim();
  return genreLine?.slice(0, 24) || "网文项目";
}

function extractMarkdownBullets(markdown: string) {
  const bullets = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, ""));
  return bullets.length ? bullets : ["打开 Markdown 查看详细内容"];
}

function extractHookLine(markdown: string) {
  return markdown.match(/(?:章尾钩子|钩子|悬念)[:：]\s*(.+)/)?.[1]?.trim();
}

function countCjkWords(markdown: string) {
  return (markdown.match(/[\u4e00-\u9fa5]/g) ?? []).length;
}

function shellQuote(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function buildCodexResumeCommand(session: CodexSessionSummary) {
  const cwdPart = session.cwd ? ` -C ${shellQuote(session.cwd)}` : "";
  return `codex resume --all${cwdPart} ${shellQuote(session.id)}`;
}

function buildCodexSlashResumeCommand(session: CodexSessionSummary) {
  return `/resume ${session.id}`;
}

function matchesCodexSessionQuery(session: CodexSessionSummary, query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;
  const source = `${session.threadName} ${session.id} ${session.cwd ?? ""}`.toLowerCase();
  return source.includes(normalizedQuery);
}

function getCodexSessionOptions(sessions: CodexSessionSummary[], query: string, limit = CODEX_SESSION_PICKER_LIMIT) {
  const options = sessions.filter((session) => matchesCodexSessionQuery(session, query));
  return Number.isFinite(limit) && limit > 0 ? options.slice(0, limit) : options;
}

function getCodexSessionPathLabel(session: CodexSessionSummary) {
  return session.cwd || "未记录工作路径";
}

function getSkillKey(skill: SkillSummary) {
  return `${skill.rootId}:${skill.path}`;
}

function getSkillSourceId(root: SkillRootSummary) {
  return `${root.client}:${root.scope}`;
}

function getSkillProjectPath(root: SkillRootSummary) {
  return root.path.replace(/\/\.(?:codex|claude|agents)\/skills(?:\.[^/]*)?$/, "");
}

function normalizeSkillProjectPath(value: string) {
  return value.trim().replace(/\/+$/, "");
}

function isSameOrChildProjectPath(projectPath: string, candidatePath: string) {
  const normalizedProject = normalizeSkillProjectPath(projectPath);
  const normalizedCandidate = normalizeSkillProjectPath(candidatePath);
  return normalizedProject === normalizedCandidate || normalizedProject.startsWith(`${normalizedCandidate}/`);
}

function formatCodexDate(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "时间未知";
  return new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function CodexSessionPicker({ sessions, selectedSessionId, onSelect, query = "", onQueryChange, limit }: CodexSessionPickerProps) {
  const options = onQueryChange ? getCodexSessionOptions(sessions, query, limit) : sessions;
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const selectValue = options.some((session) => session.id === selectedSessionId) ? selectedSessionId : "";

  return (
    <div className="codex-combobox">
      {onQueryChange && (
        <label>
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="输入关键词匹配标题、路径或 session id"
          />
        </label>
      )}
      <select
        aria-label="选择 Codex session"
        value={selectValue}
        onChange={(event) => onSelect(event.target.value)}
      >
        <option value="">{options.length ? "从匹配结果里选择 session" : "没有匹配结果"}</option>
        {options.map((session) => (
          <option key={session.id} value={session.id}>
            {session.threadName} · {formatCodexDate(session.updatedAt)}
          </option>
        ))}
      </select>
      {selectedSession && (
        <p>
          {selectedSession.id}
          {selectedSession.cwd ? ` · ${selectedSession.cwd}` : ""}
        </p>
      )}
    </div>
  );
}

function NovelShelf({
  projects,
  selectedProject,
  openProject,
  returnHome,
  createProject,
  deleteProject,
  storyRootPath,
  setStoryRootPath,
  scanStoryWorkspace,
  storyScanStatus,
  storyScanMessage,
  storyScannedAt,
  storyFileBooks,
}: {
  projects: Project[];
  selectedProject: string;
  openProject: (projectId: string) => void;
  returnHome: () => void;
  createProject: () => void;
  deleteProject: (projectId: string) => void;
  storyRootPath: string;
  setStoryRootPath: (path: string) => void;
  scanStoryWorkspace: (options?: StoryScanOptions) => void;
  storyScanStatus: "idle" | "checking" | "ok" | "error";
  storyScanMessage: string;
  storyScannedAt: string;
  storyFileBooks: StoryFileBook[];
}) {
  return (
    <>
      <PageHeader
        eyebrow="Novel Shelf"
        title="小说书架"
        description="这里先只做最直观的入口：选择一本书。进入作品以后，才出现阅读、正文、大纲、人物和剧情线。"
        action={
          <div className="header-actions">
            <button className="ghost-action" onClick={returnHome} type="button">
              <ArrowLeft size={16} />
              主页
            </button>
            <button className="primary-action" onClick={createProject} type="button">
              <Plus size={17} />
              新建小说
            </button>
          </div>
        }
      />

      <section className="story-source-panel">
        <div className="story-source-head">
          <div>
            <p className="eyebrow">oh-story source</p>
            <h3>文件书目扫描</h3>
            <span>
              按 oh-story 目录识别书目：`设定/`、`大纲/`、`正文/`、`追踪/`、`对标/`。
            </span>
          </div>
          <span className={`sync-badge ${storyScanStatus}`}>{storyScanMessage}</span>
        </div>
        <div className="story-source-form">
          <label>
            工作区路径
            <input value={storyRootPath} onChange={(event) => setStoryRootPath(event.target.value)} />
          </label>
          <button className="primary-action" onClick={() => void scanStoryWorkspace()} type="button">
            <RefreshCw size={16} />
            扫描书目
          </button>
        </div>
        <div className="story-source-meta">
          <span>{storyFileBooks.length} 本文件书目</span>
          <span>{storyFileBooks.reduce((count, book) => count + book.stats.docCount, 0)} 个 Markdown 文件</span>
          <span>{storyScannedAt ? `上次扫描：${storyScannedAt}` : "尚未扫描"}</span>
        </div>
      </section>

      <div className="book-shelf-grid">
        {projects.map((project, index) => (
          <article
            className={`shelf-book-card tone-${["red", "teal", "mustard", "violet"][index % 4]} ${
              selectedProject === project.id ? "selected" : ""
            }`}
            key={project.id}
          >
            <button className="shelf-book-open" onClick={() => openProject(project.id)} type="button">
              <span className="book-spine">
                <BookOpenText size={24} />
                <em>{String(index + 1).padStart(2, "0")}</em>
              </span>
              <span className="book-card-main">
                <small>{project.genre} / {project.status}</small>
                <strong>{project.title}</strong>
                <span>{project.pitch}</span>
                <span className="book-meta-row">
                  <b>{project.words.toLocaleString()} 字</b>
                  <b>{project.progress}% 规划</b>
                  <b>{project.updated}</b>
                </span>
                <span className="tag-row">
                  {project.tags.map((tag) => (
                    <i key={tag}>{tag}</i>
                  ))}
                </span>
              </span>
              <ChevronRight size={18} />
            </button>
            <div className="card-actions">
              <button className="danger-action" onClick={() => deleteProject(project.id)} type="button">
                <Trash2 size={16} />
                {project.id.startsWith("story-file:") ? "移出视图" : "删除"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function ReaderView({
  currentProject,
  chapters,
  theme,
  density,
  toggleTheme,
  toggleDensity,
}: {
  currentProject: Project;
  chapters: Chapter[];
  storyBook?: StoryFileBook;
  theme: Theme;
  density: Density;
  toggleTheme: () => void;
  toggleDensity: () => void;
}) {
  return (
    <LocalReaderView
      currentProject={currentProject}
      chapters={chapters}
      theme={theme}
      density={density}
      toggleTheme={toggleTheme}
      toggleDensity={toggleDensity}
    />
  );
}

function LocalReaderView({
  currentProject,
  chapters,
  theme,
  density,
  toggleTheme,
  toggleDensity,
}: {
  currentProject: Project;
  chapters: Chapter[];
  theme: Theme;
  density: Density;
  toggleTheme: () => void;
  toggleDensity: () => void;
}) {
  const readerPageRef = useRef<HTMLElement | null>(null);
  const directoryCloseTimer = useRef<number | null>(null);
  const [selected, setSelected] = useState(chapters[0]?.id ?? "");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [directoryClosing, setDirectoryClosing] = useState(false);
  const [fontPanelOpen, setFontPanelOpen] = useState(false);
  const [readerFontSize, setReaderFontSize] = useState(density === "comfortable" ? 19 : 18);
  const foundIndex = chapters.findIndex((chapter) => chapter.id === selected);
  const selectedIndex = foundIndex >= 0 ? foundIndex : 0;
  const selectedChapter = chapters[selectedIndex];
  const paragraphs = selectedChapter?.body?.length
    ? selectedChapter.body
    : makeReaderParagraphs(currentProject, selectedChapter);
  const selectedWordCount = countChapterWords(currentProject, selectedChapter);
  const goChapter = (offset: -1 | 1) => {
    const next = chapters[selectedIndex + offset];
    if (next) setSelected(next.id);
  };
  const openDirectory = () => {
    if (directoryCloseTimer.current) window.clearTimeout(directoryCloseTimer.current);
    setDirectoryClosing(false);
    setDirectoryOpen(true);
  };
  const closeDirectory = () => {
    if (!directoryOpen) return;
    if (directoryCloseTimer.current) window.clearTimeout(directoryCloseTimer.current);
    setDirectoryClosing(true);
    directoryCloseTimer.current = window.setTimeout(() => {
      setDirectoryOpen(false);
      setDirectoryClosing(false);
      directoryCloseTimer.current = null;
    }, 180);
  };
  const selectChapter = (chapterId: string) => {
    setSelected(chapterId);
    closeDirectory();
  };
  const changeReaderFontSize = (offset: -1 | 1) => {
    setReaderFontSize((value) => Math.min(24, Math.max(15, value + offset)));
  };

  useEffect(() => {
    if (!chapters.length) return;
    if (!chapters.some((chapter) => chapter.id === selected)) setSelected(chapters[0].id);
  }, [chapters, selected]);

  useEffect(
    () => () => {
      if (directoryCloseTimer.current) window.clearTimeout(directoryCloseTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!selectedChapter?.id) return;
    const scrollHost = readerPageRef.current?.closest(".page-surface") as HTMLElement | null;
    scrollHost?.scrollTo({ top: 0, behavior: "auto" });
  }, [selectedChapter?.id]);

  return (
    <>
      <div className="reader-book-head">
        <div className="reader-book-title">
          <p className="eyebrow">Reader</p>
          <h2>{currentProject.title}</h2>
        </div>
        <div className="reader-header-tools" aria-label="阅读工具">
          <button className={directoryOpen ? "active" : ""} onClick={directoryOpen ? closeDirectory : openDirectory} type="button">
            <ListTree size={17} />
            <span>目录</span>
          </button>
          <button className={theme === "night" ? "active" : ""} onClick={toggleTheme} type="button">
            <Moon size={17} />
            <span>夜间</span>
          </button>
          <div className="reader-font-control">
            <button className={fontPanelOpen ? "active" : ""} onClick={() => setFontPanelOpen((value) => !value)} type="button">
              <Gauge size={17} />
              <span>字号</span>
            </button>
            {fontPanelOpen && (
              <div className="reader-font-popover" role="dialog" aria-label="字号设置">
                <div>
                  <span>字号</span>
                  <strong>{readerFontSize}px</strong>
                </div>
                <div className="reader-font-stepper">
                  <button onClick={() => changeReaderFontSize(-1)} type="button" aria-label="减小字号">
                    A-
                  </button>
                  <button onClick={() => changeReaderFontSize(1)} type="button" aria-label="增大字号">
                    A+
                  </button>
                </div>
                <button className="reader-font-close" onClick={() => setFontPanelOpen(false)} type="button">
                  完成
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="reader-layout">
        {directoryOpen && (
          <div className={`reader-directory-layer ${directoryClosing ? "closing" : ""}`}>
            <button
              aria-label="关闭目录"
              className="reader-directory-backdrop"
              onClick={closeDirectory}
              type="button"
            />
            <aside className="reader-directory-panel" aria-label="章节目录">
              <div className="reader-directory-head">
                <div>
                  <span>目录</span>
                  <strong>{currentProject.title}</strong>
                </div>
                <em>{chapters.length} 章</em>
                <button className="reader-directory-close" onClick={closeDirectory} type="button" aria-label="关闭目录">
                  <X size={16} />
                </button>
              </div>
              <div className="reader-chapter-scroll">
                {chapters.map((chapter, index) => (
                  <button
                    className={selectedChapter?.id === chapter.id ? "active" : ""}
                    key={chapter.id}
                    onClick={() => selectChapter(chapter.id)}
                    type="button"
                  >
                    <em>{String(index + 1).padStart(2, "0")}</em>
                    <span>
                      <small>
                        {chapter.volume} · {formatChapterWordCount(countChapterWords(currentProject, chapter))}
                      </small>
                      <strong>{chapter.title}</strong>
                    </span>
                  </button>
                ))}
              </div>
            </aside>
          </div>
        )}

        <article className="reader-page" ref={readerPageRef}>
          {selectedChapter ? (
            <>
              <div className="reader-title-block">
                <p className="eyebrow">{selectedChapter.volume}</p>
                <h3>{selectedChapter.title}</h3>
                <span>
                  第 {selectedIndex + 1} 章 / 共 {chapters.length} 章 · {formatChapterWordCount(selectedWordCount)}
                </span>
              </div>
              <div className="reader-text" style={{ fontSize: `${readerFontSize}px` }}>
                {paragraphs.map((paragraph, index) => (
                  <p key={`${selectedChapter.id}-${index}`}>{paragraph}</p>
                ))}
              </div>
              <div className="reader-controls">
                <button className="ghost-action" disabled={selectedIndex === 0} onClick={() => goChapter(-1)} type="button">
                  上一章
                </button>
                <button
                  className="primary-action"
                  disabled={selectedIndex >= chapters.length - 1}
                  onClick={() => goChapter(1)}
                  type="button"
                >
                  下一章
                </button>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <BookOpenText size={22} />
              <strong>还没有正文</strong>
              <p>添加章节后，这里会展示接近网页小说站的阅读版式。</p>
            </div>
          )}
        </article>
      </div>
    </>
  );
}

function DraftEditorView({
  currentProject,
  value,
  onChange,
}: {
  currentProject: Project;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Draft"
        title="正文编辑"
        description="这里先放单本书的本地草稿。剧情线、大纲和人物设定都在同一本书的侧栏导航里，不再出现在书架层。"
        action={
          <button className="primary-action locked" type="button" disabled>
            <Lock size={17} />
            自动写作未上架
          </button>
        }
      />
      <div className="editor-layout">
        <section className="draft-editor-panel">
          <textarea
            aria-label="正文草稿"
            placeholder={`《${currentProject.title}》正文草稿\n\n从这里开始写第一章。`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </section>
        <aside className="editor-notes">
          <h3>写作信息</h3>
          <StatusLine label="作品" state={currentProject.title} />
          <StatusLine label="类型" state={currentProject.genre} />
          <StatusLine label="当前状态" state={currentProject.status} />
          <p className="rail-copy">草稿保存在浏览器本地。之后接真实文件读写时，这里可以变成章节级编辑器。</p>
        </aside>
      </div>
    </>
  );
}

function PlotLineView({
  currentProject,
  chapters,
  storyBook,
}: {
  currentProject: Project;
  chapters: Chapter[];
  storyBook?: StoryFileBook;
}) {
  if (storyBook) {
    return (
      <StoryMarkdownExplorer
        storyBook={storyBook}
        initialSection="tracking"
        eyebrow="Tracking"
        title="追踪与剧情线"
        description="直接查看 `追踪/伏笔.md`、`追踪/时间线.md`、`追踪/角色状态.md` 和 `追踪/上下文.md`。"
      />
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Plot Line"
        title="剧情发展线"
        description={`只针对《${currentProject.title}》展示主线推进、人物变化和悬念回收。`}
      />
      <div className="plotline-board">
        {chapters.map((chapter, chapterIndex) => (
          <article className="plot-step" key={chapter.id}>
            <span className="plot-index">{String(chapterIndex + 1).padStart(2, "0")}</span>
            <div>
              <small>{chapter.volume} / {chapter.state}</small>
              <h3>{chapter.title}</h3>
              <div className="plot-lanes">
                {chapter.scenes.map((scene, sceneIndex) => (
                  <span key={scene}>
                    <b>{sceneIndex + 1}</b>
                    {scene}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function CharacterView({
  currentProject,
  worldCards,
  addWorldCard,
  deleteWorldCard,
  storyBook,
}: {
  currentProject: Project;
  worldCards: WorldCard[];
  addWorldCard: () => void;
  deleteWorldCard: (id: string) => void;
  storyBook?: StoryFileBook;
}) {
  if (storyBook) {
    return (
      <StoryMarkdownExplorer
        storyBook={storyBook}
        initialSection="setting"
        eyebrow="Setting"
        title="人物与设定文件"
        description="直接读取 oh-story 的 `设定/` 目录，每个人物、势力和世界观主题都应该是独立 Markdown 文件。"
      />
    );
  }

  const characters = worldCards.filter((card) => card.kind === "character");
  const visibleCharacters = characters.length ? characters : worldCards;
  const settings = worldCards.filter((card) => card.kind !== "character");
  const leadNames = characters.slice(0, 2).map((card) => card.title).join(" x ");

  return (
    <>
      <PageHeader
        eyebrow="Characters"
        title="人物与设定"
        description="人物描述、人物关系和世界设定都放在单本书内部，避免入口层变成杂乱工具箱。"
        action={
          <button className="primary-action" onClick={addWorldCard} type="button">
            <Plus size={17} />
            新建条目
          </button>
        }
      />
      <div className="summary-grid">
        <article>
          <span>核心人设</span>
          <strong>{currentProject.leads ?? (leadNames || "等待补充")}</strong>
          <p>{currentProject.audience ?? "按当前作品受众总结人物吸引点。"}</p>
        </article>
        <article>
          <span>关系动态</span>
          <strong>{leadNames || "未绑定主角"}</strong>
          <p>从互相试探到并肩托付，人物页后续可定时汇总关系变化和情绪节点。</p>
        </article>
        <article>
          <span>设定负载</span>
          <strong>{settings.length} 条世界设定</strong>
          <p>{settings.map((card) => card.title).slice(0, 3).join(" / ") || "暂无设定条目。"}</p>
        </article>
      </div>
      <div className="character-layout">
        <section className="character-list">
          <div className="section-title">
            <h3>人物描述</h3>
            <span className="status-pill">{characters.length} 人</span>
          </div>
          {visibleCharacters.length === 0 ? (
            <div className="empty-state">
              <UserRound size={22} />
              <strong>还没有人物</strong>
              <p>先新建条目，再补人物描述、身份和关系。</p>
            </div>
          ) : (
            visibleCharacters.map((card) => (
              <article className="character-card" key={card.id}>
                <div className="card-icon">
                  <UserRound size={20} />
                </div>
                <div>
                  <span>{card.meta}</span>
                  <h3>{card.title}</h3>
                  <p>{card.body}</p>
                </div>
                <button className="icon-button danger" title="删除条目" onClick={() => deleteWorldCard(card.id)} type="button">
                  <Trash2 size={15} />
                </button>
              </article>
            ))
          )}
        </section>
        <aside className="setting-list">
          <div className="section-title">
            <h3>设定条目</h3>
            <span className="status-pill">{settings.length} 条</span>
          </div>
          {settings.length === 0 ? (
            <p className="empty-copy">还没有世界观、组织或时间线条目。</p>
          ) : (
            settings.map((card) => {
              const Icon = worldIconMap[card.kind];
              return (
                <article key={card.id}>
                  <Icon size={18} />
                  <div>
                    <strong>{card.title}</strong>
                    <span>{card.meta}</span>
                  </div>
                  <button className="icon-button danger" title="删除条目" onClick={() => deleteWorldCard(card.id)} type="button">
                    <Trash2 size={15} />
                  </button>
                </article>
              );
            })
          )}
        </aside>
      </div>
    </>
  );
}

function makeReaderParagraphs(project: Project, chapter?: Chapter) {
  if (!chapter) return [project.pitch];
  return [
    project.pitch,
    `${chapter.scenes[0] ?? "故事从这里展开"}。雾气压低了街灯，人物的选择被推到读者面前。`,
    `${chapter.scenes[1] ?? "新的线索浮现"}，这段会在正式接入正文后替换为真实章节内容。`,
    `${chapter.scenes[2] ?? "章节末尾留下转折"}。当前版本先提供阅读骨架，方便你确认书内层级是否顺手。`,
  ];
}

function countChapterWords(project: Project, chapter?: Chapter) {
  const sourceParagraphs = chapter?.body?.length ? chapter.body : makeReaderParagraphs(project, chapter);
  return countReadableWords(sourceParagraphs.join(""));
}

function countReadableWords(text: string) {
  const normalized = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "");
  const cjkCount = normalized.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  const wordCount = normalized.match(/[A-Za-z0-9]+(?:[-_'][A-Za-z0-9]+)*/g)?.length ?? 0;
  return cjkCount + wordCount;
}

function formatChapterWordCount(count: number) {
  return `${count.toLocaleString("zh-CN")} 字`;
}

function ArchiveView({
  currentProject,
  updateProject,
  storyBook,
}: {
  currentProject: Project;
  updateProject: (project: Project) => void;
  storyBook?: StoryFileBook;
}) {
  if (storyBook) {
    const hasDoc = (pattern: RegExp) => storyBook.docs.some((doc) => pattern.test(doc.path));
    return (
      <>
        <StoryMarkdownExplorer
          storyBook={storyBook}
          initialSection="archive"
          eyebrow="Archive"
          title="作品档案文件"
          description="文件书目的档案信息来自真实 Markdown：优先看题材定位、写作规范、关系和项目规则。"
        />
        <section className="story-contract-panel">
          <div className="section-title">
            <div>
              <h3>oh-story 文件契约</h3>
              <p>写作 skill 后续会围绕这些 MD 文件读写状态；可视化只读取它们，不另造一套状态。</p>
            </div>
            <span className="status-pill">文件优先</span>
          </div>
          <div className="story-contract-grid">
            {storyRequiredFiles.map((group) => (
              <article key={group.label}>
                <strong>{group.label}</strong>
                {group.files.map((file) => {
                  const exists = hasDoc(storyContractPattern(file));
                  return (
                    <span className={exists ? "exists" : ""} key={file}>
                      {exists ? "已发现" : "按需生成"} · {file}
                    </span>
                  );
                })}
              </article>
            ))}
          </div>
        </section>
      </>
    );
  }

  const saveProject = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    updateProject({
      ...currentProject,
      title: String(form.get("title") ?? currentProject.title),
      genre: String(form.get("genre") ?? currentProject.genre),
      pitch: String(form.get("pitch") ?? currentProject.pitch),
      tags: String(form.get("tags") ?? "")
        .split(/[\/,，、]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      updated: "刚刚",
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Archive"
        title="作品档案"
        description="先把作品元数据、分类标签、平台字段独立出来，后面发布适配器直接读取。"
        action={
          <button className="primary-action" form="project-archive-form" type="submit">
            <ClipboardCheck size={17} />
            保存草稿
          </button>
        }
      />
      <div className="archive-layout">
        <form className="form-panel" id="project-archive-form" key={currentProject.id} onSubmit={saveProject}>
          <label>
            作品名
            <input defaultValue={currentProject.title} name="title" />
          </label>
          <label>
            类型
            <input defaultValue={currentProject.genre} name="genre" />
          </label>
          <label>
            一句话简介
            <textarea defaultValue={currentProject.pitch} name="pitch" />
          </label>
          <label>
            标签
            <input defaultValue={currentProject.tags.join(" / ")} name="tags" />
          </label>
        </form>
        <section className="cover-panel">
          <div className="cover-art">
            <Sparkles size={26} />
            <strong>{currentProject.title}</strong>
            <span>{currentProject.genre}</span>
          </div>
          <div className="platform-fields">
            <StatusLine label="封面" state="预留字段" />
            <StatusLine label="简介" state="可同步" good />
            <StatusLine label="平台标签" state="待映射" />
          </div>
        </section>
      </div>
    </>
  );
}

function Outline({
  currentProject,
  chapters,
  moveChapter,
  addChapter,
  deleteChapter,
  storyBook,
}: {
  currentProject: Project;
  chapters: Chapter[];
  moveChapter: (id: string, direction: -1 | 1) => void;
  addChapter: () => void;
  deleteChapter: (id: string) => void;
  storyBook?: StoryFileBook;
}) {
  if (storyBook) {
    return (
      <StoryMarkdownExplorer
        storyBook={storyBook}
        initialSection="outline"
        eyebrow="Outline"
        title="大纲文件"
        description="按 oh-story 的文件契约读取 `大纲/大纲.md`、卷纲和逐章细纲；生成和维护交给 story skill，页面只做可视化。"
      />
    );
  }

  return (
    <LocalOutline
      currentProject={currentProject}
      chapters={chapters}
      moveChapter={moveChapter}
      addChapter={addChapter}
      deleteChapter={deleteChapter}
    />
  );
}

function LocalOutline({
  currentProject,
  chapters,
  moveChapter,
  addChapter,
  deleteChapter,
}: {
  currentProject: Project;
  chapters: Chapter[];
  moveChapter: (id: string, direction: -1 | 1) => void;
  addChapter: () => void;
  deleteChapter: (id: string) => void;
}) {
  const [selected, setSelected] = useState(chapters[0]?.id ?? "");
  const selectedChapter = chapters.find((item) => item.id === selected) ?? chapters[0];
  const volumes = [...new Set(chapters.map((chapter) => chapter.volume))];
  const hooks = chapters.map((chapter) => chapter.hook).filter(Boolean).slice(-3);

  return (
    <>
      <PageHeader
        eyebrow="Outline"
        title="结构大纲"
        description="这里优先展示 AI 写作时最需要回看的主线总结、阶段推进和伏笔钩子。"
        action={
          <button className="primary-action" onClick={addChapter} type="button">
            <Plus size={17} />
            添加章节
          </button>
        }
      />
      <div className="summary-grid">
        <article>
          <span>作品主线</span>
          <strong>{currentProject.title}</strong>
          <p>{currentProject.premise ?? currentProject.pitch}</p>
        </article>
        <article>
          <span>阶段结构</span>
          <strong>{volumes.length || 0} 卷 / {chapters.length} 章</strong>
          <p>{volumes.slice(0, 5).join(" -> ") || "等待 AI 生成章节阶段。"}</p>
        </article>
        <article>
          <span>近期钩子</span>
          <strong>{hooks.length ? "已埋伏笔" : "待更新"}</strong>
          <p>{hooks.join(" / ") || "章节生成后会在这里提取关键悬念。"}</p>
        </article>
      </div>
      <div className="outline-layout">
        <section className="chapter-list">
          {chapters.length === 0 ? (
            <div className="empty-state">
              <ListTree size={22} />
              <strong>还没有章节</strong>
              <p>先添加一个章节，再继续拆场景和剧情节点。</p>
              <button className="primary-action" onClick={addChapter} type="button">
                <Plus size={17} />
                添加章节
              </button>
            </div>
          ) : (
            chapters.map((chapter, index) => (
              <article className={`chapter-row ${selected === chapter.id ? "selected" : ""}`} key={chapter.id}>
                <button className="drag-handle" title="选择章节" onClick={() => setSelected(chapter.id)} type="button">
                  <GripVertical size={16} />
                </button>
                <button className="chapter-main" onClick={() => setSelected(chapter.id)} type="button">
                  <span>{chapter.volume}</span>
                  <strong>{chapter.title}</strong>
                  <small>{chapter.scenes.length} 个场景 · {chapter.state}</small>
                </button>
                <div className="row-tools">
                  <IconButton title="上移" onClick={() => moveChapter(chapter.id, -1)}>
                    <ChevronRight className="rotate-up" size={16} />
                  </IconButton>
                  <IconButton title="下移" onClick={() => moveChapter(chapter.id, 1)}>
                    <ChevronRight className="rotate-down" size={16} />
                  </IconButton>
                  <IconButton title="删除章节" onClick={() => deleteChapter(chapter.id)}>
                    <Trash2 size={16} />
                  </IconButton>
                </div>
                <span className="chapter-index">{String(index + 1).padStart(2, "0")}</span>
              </article>
            ))
          )}
        </section>
        <section className="scene-panel">
          {selectedChapter ? (
            <>
              <p className="eyebrow">Scene Board</p>
              <h3>{selectedChapter.title}</h3>
              <div className="scene-stack">
                {selectedChapter.scenes.map((scene, index) => (
                  <div className="scene-item" key={scene}>
                    <span>{index + 1}</span>
                    <p>{scene}</p>
                  </div>
                ))}
              </div>
              <div className="chapter-summary-box">
                <StatusLine label="写作焦点" state={selectedChapter.focus ?? selectedChapter.state} good />
                <p>{selectedChapter.summary ?? "等待 AI 更新本章摘要。"}</p>
                {selectedChapter.hook && <small>结尾钩子：{selectedChapter.hook}</small>}
              </div>
            </>
          ) : (
            <p className="empty-copy">选择章节后会显示场景拆分。</p>
          )}
        </section>
      </div>
    </>
  );
}

const worldIconMap = {
  character: UserRound,
  faction: GitBranch,
  rule: Globe2,
  timeline: CircleDot,
} satisfies Record<WorldCard["kind"], React.ElementType>;

function WorldView({ worldCards, addWorldCard }: { worldCards: WorldCard[]; addWorldCard: () => void }) {
  return (
    <>
      <PageHeader
        eyebrow="World"
        title="人物与设定"
        description="把人物、组织、规则、时间线都作为可复用知识卡管理，后续可给写作和发布检查调用。"
        action={
          <button className="primary-action" onClick={addWorldCard} type="button">
            <Plus size={17} />
            新建卡片
          </button>
        }
      />
      <div className="world-grid">
        {worldCards.map((card) => {
          const Icon = worldIconMap[card.kind];
          return (
            <article className="world-card" key={card.id}>
              <div className="card-icon">
                <Icon size={20} />
              </div>
              <span>{card.meta}</span>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
            </article>
          );
        })}
      </div>
      <section className="timeline-panel">
        <h3>时间线</h3>
        {["七年前：第六次潮汐后城市档案重写", "现在：失眠者数量异常上升", "三周后：第七次潮汐预计抵达"].map((item) => (
          <div className="timeline-item" key={item}>
            <CircleDot size={15} />
            <span>{item}</span>
          </div>
        ))}
      </section>
    </>
  );
}

function PublishView({
  publishJobs,
  queuePublishJob,
  deletePublishJob,
  storyBook,
  chapters,
}: {
  publishJobs: PublishJob[];
  queuePublishJob: (adapterId: string, chapterId: string) => void;
  deletePublishJob: (id: string) => void;
  storyBook?: StoryFileBook;
  chapters: Chapter[];
}) {
  const [selectedAdapterId, setSelectedAdapterId] = useState("selfhosted");
  const publishableChapters = useMemo(() => getPublishableChapters(chapters), [chapters]);
  const [selectedChapterId, setSelectedChapterId] = useState(publishableChapters[0]?.id ?? "");
  const [copyStatus, setCopyStatus] = useState("右键章节名复制标题");
  const publishDoc = storyBook?.docs.find((doc) => doc.path === "设定/发布信息.md");
  const metadata = publishDoc ? parsePublishMetadata(publishDoc.markdown) : null;
  const displayedTitle = metadata?.bookTitle || storyBook?.title || "未填写书名";
  const selectedAdapter = publishAdapters.find((adapter) => adapter.id === selectedAdapterId);
  const selectedChapter =
    publishableChapters.find((chapter) => chapter.id === selectedChapterId) ?? publishableChapters[0];
  const chapterBody = buildPublishChapterBody(selectedChapter?.body ?? []);

  useEffect(() => {
    if (publishableChapters.some((chapter) => chapter.id === selectedChapterId)) return;
    setSelectedChapterId(publishableChapters[0]?.id ?? "");
  }, [publishableChapters, selectedChapterId]);

  const copyPublishText = async (value: string, success: string) => {
    if (!value.trim()) {
      setCopyStatus("当前章节没有可复制内容");
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(success);
    } catch {
      setCopyStatus("复制失败，请手动选择文本");
    }
  };

  const copyChapterTitle = (event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    if (!selectedChapter) return;
    const title = getPublishChapterTitle(selectedChapter.title);
    void copyPublishText(title, `已复制章节名：${title}`);
  };

  return (
    <>
      <PageHeader
        eyebrow="Publish"
        title="发布中心"
        description="左侧选择目标平台，右侧核对发布资料。资料始终读取本书的设定/发布信息.md。"
        action={
          <div className="header-actions">
            <button
              className="primary-action"
              disabled={!selectedChapter}
              onClick={() => selectedChapter && queuePublishJob(selectedAdapterId, selectedChapter.id)}
              type="button"
            >
              <Rocket size={17} />
              加入{selectedAdapter ? `「${selectedAdapter.name}」` : ""}队列
            </button>
          </div>
        }
      />
      <div className="publish-layout">
        <section className="adapter-list">
          <div className="publish-column-heading">
            <div>
              <p className="eyebrow">Platforms</p>
              <h3>发布网站</h3>
            </div>
            <span>{publishAdapters.length} 个</span>
          </div>
          {publishAdapters.map((adapter) => {
            const cardContent = (
              <>
                <div className="adapter-card-main">
                  <span className="adapter-mark">
                    <Globe2 size={18} />
                  </span>
                  <div>
                    <span className="status-pill">{adapter.state}</span>
                    <h3>{adapter.name}</h3>
                    <p>{adapter.risk}</p>
                  </div>
                </div>
                <small>
                  {selectedAdapterId === adapter.id && <Check size={14} />}
                  {adapter.url ? <ExternalLink size={14} /> : null}
                  {adapter.auth}
                </small>
              </>
            );

            return adapter.url ? (
              <a
                className={`adapter-card ${selectedAdapterId === adapter.id ? "selected" : ""}`}
                href={adapter.url}
                key={adapter.name}
                onClick={() => setSelectedAdapterId(adapter.id)}
                rel="noreferrer"
                target="_blank"
              >
                {cardContent}
              </a>
            ) : (
              <button
                aria-pressed={selectedAdapterId === adapter.id}
                className={`adapter-card ${selectedAdapterId === adapter.id ? "selected" : ""}`}
                key={adapter.name}
                onClick={() => setSelectedAdapterId(adapter.id)}
                type="button"
              >
                {cardContent}
              </button>
            );
          })}
        </section>

        <section className="publish-metadata-panel">
          <div className="publish-chapter-panel">
            <div className="publish-chapter-picker">
              <label htmlFor="publish-chapter-select">发布章节</label>
              <select
                id="publish-chapter-select"
                value={selectedChapter?.id ?? ""}
                onChange={(event) => {
                  setSelectedChapterId(event.target.value);
                  setCopyStatus("右键章节名复制标题");
                }}
              >
                {publishableChapters.map((chapter, index) => (
                  <option key={chapter.id} value={chapter.id}>
                    {getPublishChapterLabel(chapter, index)}
                  </option>
                ))}
              </select>
            </div>

            {selectedChapter ? (
              <div className="publish-chapter-copy">
                <div
                  className="publish-chapter-title"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      const title = getPublishChapterTitle(selectedChapter.title);
                      void copyPublishText(title, `已复制章节名：${title}`);
                    }
                  }}
                  onContextMenu={copyChapterTitle}
                  role="button"
                  tabIndex={0}
                  title="右键复制章节名"
                >
                  <span>当前章节</span>
                  <strong>{selectedChapter.title}</strong>
                  <small>{formatChapterWordCount(countReadableWords(chapterBody))}</small>
                </div>
                <button
                  className="ghost-action publish-copy-body"
                  onClick={() =>
                    void copyPublishText(
                      chapterBody,
                      `已复制${getPublishChapterLabel(
                        selectedChapter,
                        publishableChapters.findIndex((chapter) => chapter.id === selectedChapter.id),
                      )}正文，共 ${countReadableWords(chapterBody).toLocaleString("zh-CN")} 字`,
                    )
                  }
                  type="button"
                >
                  <ClipboardCheck size={16} />
                  复制本章正文
                </button>
              </div>
            ) : (
              <p className="empty-copy">当前作品还没有可发布的正文章节。</p>
            )}

            <p className="publish-copy-status" aria-live="polite">
              <CircleDot size={13} />
              {copyStatus}
            </p>
          </div>

          <div className="publish-metadata-head">
            <div>
              <p className="eyebrow">Publishing Profile</p>
              <h3>作品发布资料</h3>
              <code>{publishDoc?.path ?? "设定/发布信息.md"}</code>
            </div>
            <span className="status-pill">{publishDoc ? "MD 已读取" : "等待文件"}</span>
          </div>

          {metadata ? (
            <>
              <div className="publish-title-block">
                <span>书本名称</span>
                <h2>{displayedTitle}</h2>
              </div>

              <div className="publish-fact-grid">
                <div>
                  <span>目标读者</span>
                  <strong>{metadata.audience || "未填写"}</strong>
                </div>
                <div>
                  <span>主角名</span>
                  <strong>{metadata.protagonists.join("、") || "未填写"}</strong>
                </div>
              </div>

              <div className="publish-metadata-section">
                <span>作品标签</span>
                <div className="publish-tag-list">
                  {metadata.tags.length > 0 ? metadata.tags.map((tag) => <i key={tag}>{tag}</i>) : <em>未填写</em>}
                </div>
              </div>

              <div className="publish-metadata-section">
                <span>作品简介</span>
                <p>{metadata.summary || "未填写作品简介。"}</p>
              </div>

              <div className="publish-metadata-section selling-point">
                <span>核心卖点</span>
                <p>{metadata.sellingPoint || "未填写核心卖点。"}</p>
              </div>

              <div className="publish-source-note">
                <FileText size={15} />
                <span>
                  最近读取：{publishDoc ? new Date(publishDoc.updatedAt).toLocaleString("zh-CN", { hour12: false }) : "未知"}
                </span>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <FileText size={22} />
              <strong>还没有发布资料</strong>
              <p>在本书目录创建“设定/发布信息.md”，刷新本书后会自动展示在这里。</p>
            </div>
          )}
        </section>

        <section className="pipeline-panel publish-pipeline-wide">
          <div className="publish-pipeline-grid">
            <div>
              <h3>发布流程方案</h3>
              {["选择作品与章节", "元数据检查", "平台字段映射", "预览 payload", "加入发布队列", "人工确认后执行"].map(
                (step, index) => (
                  <div className="pipeline-step" key={step}>
                    <span>{index + 1}</span>
                    <p>{step}</p>
                    {index < 3 ? <Check size={15} /> : <Lock size={15} />}
                  </div>
                ),
              )}
            </div>

            <div className="queue-stack">
              <h4>发布队列</h4>
              {publishJobs.length === 0 ? (
                <p className="empty-copy">还没有发布任务。真实外发仍保留人工确认，避免误发。</p>
              ) : (
                publishJobs.map((job) => (
                  <div className="queue-item" key={job.id}>
                    <span>{job.status}</span>
                    <strong>{publishAdapters.find((adapter) => adapter.id === job.adapterId)?.name ?? job.adapterId}</strong>
                    <small>
                      {chapters.find((chapter) => chapter.id === job.chapterId)?.title ?? "章节已不存在"} · {job.createdAt}
                    </small>
                    <button
                      className="icon-button danger"
                      title="移出队列"
                      onClick={() => deletePublishJob(job.id)}
                      type="button"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

type CcSwitchProfile = {
  id: string;
  name: string;
  appType: string;
  isCurrent: boolean;
  sourceKind: "cc-switch" | "codex-config" | "file";
  sourceFile: string;
  provider: string;
  endpoint: string;
  model: string;
  wireApi?: string;
  reasoningEffort?: string;
  disableResponseStorage?: boolean;
  requiresOpenAIAuth?: boolean;
  authSource?: string;
  authScheme?: "bearer" | "x-api-key";
  secretPreview: string;
  secret?: string;
  hasSecret: boolean;
};

type ProbeResponse = {
  root?: string;
  files?: string[];
  profiles?: CcSwitchProfile[];
  candidates?: string[];
  error?: string;
};

type TestResponse = {
  ok?: boolean;
  status?: number;
  elapsedMs?: number;
  testUrl?: string;
  proxyUrl?: string;
  profile?: CcSwitchProfile;
  assistantText?: string;
  request?: {
    method: string;
    url: string;
    wireApi: string;
    body?: unknown;
  } | null;
  responsePreview?: string;
  diagnosis?: {
    category: string;
    label: string;
    description: string;
  };
  error?: string;
};

type ModelListItem = {
  id: string;
  ownedBy?: string;
  created?: number;
};

type ModelFetchAttempt = {
  url: string;
  ok: boolean;
  status?: number;
  elapsedMs: number;
  modelsCount: number;
  proxyUrl?: string;
  responsePreview?: string;
  error?: string;
  diagnosis?: {
    category: string;
    label: string;
    description: string;
  };
};

type ModelListResponse = {
  ok?: boolean;
  status?: number;
  elapsedMs?: number;
  modelsUrl?: string;
  proxyUrl?: string;
  profile?: CcSwitchProfile;
  request?: {
    method: string;
    url: string;
    wireApi: string;
    body?: unknown;
  } | null;
  attempts?: ModelFetchAttempt[];
  models?: ModelListItem[];
  responsePreview?: string;
  parseError?: string;
  diagnosis?: {
    category: string;
    label: string;
    description: string;
  };
  error?: string;
};

const ccSwitchCategories = [
  { id: "claude", label: "Claude CLI", mark: "C" },
  { id: "claude-desktop", label: "Claude 客户端", mark: "CD" },
  { id: "codex", label: "Codex", mark: "CX" },
  { id: "gemini", label: "Gemini", mark: "G" },
  { id: "openclaw", label: "OpenClaw", mark: "O" },
  { id: "external", label: "其他", mark: "+" },
];

const diagnosisGuide = [
  { label: "网络/代理", text: "无 HTTP 响应、超时、DNS/TLS/代理失败" },
  { label: "鉴权", text: "401/403、invalid key/token" },
  { label: "URL/协议", text: "404、路径或 wire_api 不匹配" },
  { label: "模型/格式", text: "400/422、模型名或请求体不被支持" },
  { label: "限流/额度", text: "429、quota 或 rate limit" },
  { label: "服务端", text: "5xx、网关/WAF/网页拦截" },
  { label: "配置缺失", text: "缺 URL、密钥、模型或协议字段" },
  { label: "未知", text: "保留原始响应，继续人工判断" },
];

function CcSwitchSyncPanel() {
  const [configPath, setConfigPath] = usePersistentState("ks.ccSwitchConfigPath", "~/.cc-switch");
  const [profiles, setProfiles] = usePersistentState<CcSwitchProfile[]>("ks.ccSwitchProfiles", []);
  const [candidates, setCandidates] = usePersistentState<string[]>("ks.ccSwitchCandidates", []);
  const [selectedProfile, setSelectedProfile] = usePersistentState("ks.ccSwitchSelectedProfile", "");
  const [activeCategory, setActiveCategory] = usePersistentState("ks.ccSwitchActiveCategory", "claude");
  const [lastScannedAt, setLastScannedAt] = usePersistentState("ks.ccSwitchLastScannedAt", "");
  const [status, setStatus] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const [message, setMessage] = useState(profiles.length > 0 ? `已缓存 ${profiles.length} 个配置` : "未同步");
  const [testDetail, setTestDetail] = useState<TestResponse | null>(null);
  const [modelListDetail, setModelListDetail] = useState<ModelListResponse | null>(null);
  const [testPrompt, setTestPrompt] = usePersistentState("ks.ccSwitchTestPrompt", "Who are you?");
  const [testModels, setTestModels] = usePersistentState<Record<string, string>>("ks.ccSwitchTestModels", {});

  const categories = useMemo(() => {
    const known = new Set(ccSwitchCategories.map((item) => item.id));
    const dynamic = [...new Set(profiles.map((item) => item.appType || "external"))]
      .filter((appType) => !known.has(appType))
      .map((appType) => ({ id: appType, label: appType, mark: appType.slice(0, 2).toUpperCase() }));
    return [...ccSwitchCategories, ...dynamic].filter((category) =>
      profiles.some((item) => normalizeAppType(item.appType) === category.id),
    );
  }, [profiles]);

  const filteredProfiles = useMemo(
    () => profiles.filter((item) => normalizeAppType(item.appType) === activeCategory),
    [activeCategory, profiles],
  );
  const currentProfile =
    profiles.find((item) => item.id === selectedProfile) ?? filteredProfiles[0] ?? profiles[0];
  const currentProfileId = currentProfile?.id ?? "";
  const modelOptions = useMemo(() => {
    const ids = [
      currentProfile?.model && currentProfile.model !== "未声明" ? currentProfile.model : "",
      ...(modelListDetail?.profile?.id === currentProfileId
        ? modelListDetail.models?.map((model) => model.id) ?? []
        : []),
    ].filter(Boolean);
    return [...new Set(ids)];
  }, [currentProfile?.model, currentProfileId, modelListDetail]);
  const storedTestModel = testModels[currentProfileId] || "";
  const selectedTestModel =
    storedTestModel && modelOptions.includes(storedTestModel)
      ? storedTestModel
      : modelOptions[0] || currentProfile?.model || "";

  const setSelectedTestModel = (model: string) => {
    if (!currentProfileId) return;
    setTestModels((items) => ({ ...items, [currentProfileId]: model }));
  };

  const scanConfigPath = async () => {
    setStatus("checking");
    setMessage(configPath.trim() ? "扫描配置目录中" : "查找候选目录中");
    try {
      const response = await fetch("/api/cswitch/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: configPath }),
      });
      const payload = (await response.json()) as ProbeResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "扫描失败");
      const nextProfiles = payload.profiles ?? [];
      setProfiles(nextProfiles);
      setCandidates(payload.candidates ?? []);
      const nextCategory = chooseCategory(nextProfiles, activeCategory);
      setActiveCategory(nextCategory);
      const profileInCategory = nextProfiles.find((item) => normalizeAppType(item.appType) === nextCategory);
      setSelectedProfile(profileInCategory?.id || nextProfiles[0]?.id || "");
      setLastScannedAt(new Date().toLocaleString("zh-CN", { hour12: false }));
      setStatus(nextProfiles.length > 0 ? "ok" : "idle");
      setMessage(nextProfiles.length > 0 ? `发现 ${nextProfiles.length} 个配置` : "未发现可用配置");
      setTestDetail(null);
      setModelListDetail(null);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "扫描失败");
    }
  };

  const testSelectedProfile = async () => {
    if (!configPath.trim()) {
      setStatus("error");
      setMessage("先填写 CC Switch 配置目录");
      return;
    }
    const targetProfileId = currentProfileId;
    if (!targetProfileId) {
      setStatus("error");
      setMessage("当前分类没有可测试配置");
      return;
    }

    setStatus("checking");
    setMessage("测试连接中");
    try {
      const response = await fetch("/api/cswitch/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: configPath,
          profileId: targetProfileId,
          model: testModels[targetProfileId] || selectedTestModel,
          prompt: testPrompt,
        }),
      });
      const payload = (await response.json()) as TestResponse;
      if (!response.ok) throw new Error(payload.error ?? "测试失败");
      setTestDetail(payload);
      setStatus(payload.ok ? "ok" : "error");
      setMessage(
        payload.ok
          ? `测试通过 · ${payload.elapsedMs ?? "-"}ms`
          : `测试失败 · ${payload.diagnosis?.label ?? `HTTP ${payload.status ?? "无响应"}`}`,
      );
    } catch (error) {
      setStatus("error");
      const errorMessage = error instanceof Error ? error.message : "测试失败";
      setMessage(errorMessage);
      setTestDetail({ ok: false, error: errorMessage });
    }
  };

  const fetchSelectedProfileModels = async () => {
    if (!configPath.trim()) {
      setStatus("error");
      setMessage("先填写 CC Switch 配置目录");
      return;
    }
    const targetProfileId = currentProfileId;
    if (!targetProfileId) {
      setStatus("error");
      setMessage("当前分类没有可获取模型的配置");
      return;
    }

    setStatus("checking");
    setMessage("获取模型列表中");
    try {
      const response = await fetch("/api/cswitch/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: configPath, profileId: targetProfileId }),
      });
      const payload = (await response.json()) as ModelListResponse;
      if (!response.ok) throw new Error(payload.error ?? "获取模型列表失败");
      setModelListDetail(payload);
      const availableModels = payload.models?.map((model) => model.id) ?? [];
      const profile = profiles.find((item) => item.id === targetProfileId);
      if (availableModels.length > 0) {
        const current = testModels[targetProfileId];
        const nextModel = availableModels.includes(current)
          ? current
          : profile?.model && availableModels.includes(profile.model)
            ? profile.model
            : availableModels[0];
        setTestModels((items) => ({ ...items, [targetProfileId]: nextModel }));
      }
      setStatus(payload.ok ? "ok" : "error");
      setMessage(
        payload.ok
          ? `获取到 ${payload.models?.length ?? 0} 个模型`
          : `获取失败 · ${payload.diagnosis?.label ?? `HTTP ${payload.status ?? "无响应"}`}`,
      );
    } catch (error) {
      setStatus("error");
      const errorMessage = error instanceof Error ? error.message : "获取模型列表失败";
      setMessage(errorMessage);
      setModelListDetail({ ok: false, error: errorMessage, models: [] });
    }
  };

  return (
    <section className="config-panel cc-sync-panel">
      <div className="section-title">
        <div>
          <h3>CC Switch 外部配置源</h3>
          <p>读取 CC Switch 配置库，并合并 Codex 的 ~/.codex/config.toml；测试时按真实 wire_api 发起最小模型请求。</p>
          {lastScannedAt && <small>上次扫描：{lastScannedAt}</small>}
        </div>
        <span className={`sync-badge ${status}`}>{message}</span>
      </div>

      <div className="sync-form">
        <label>
          配置目录或配置文件
          <input
            placeholder="例如 ~/Library/Application Support/CC Switch"
            value={configPath}
            onChange={(event) => setConfigPath(event.target.value)}
          />
        </label>
        <button className="ghost-action" onClick={scanConfigPath} type="button">
          <Search size={16} />
          扫描
        </button>
        <button className="primary-action" onClick={testSelectedProfile} type="button">
          <Activity size={17} />
          测试连接
        </button>
        <button className="ghost-action" onClick={fetchSelectedProfileModels} type="button">
          <ListTree size={16} />
          获取模型列表
        </button>
      </div>

      <div className="test-controls">
        <div className="test-controls-title">
          <strong>测试参数</strong>
          <span>{currentProfile ? `当前配置：${currentProfile.name}` : "请先扫描并选择配置"}</span>
        </div>
        <div className="test-controls-fields">
          <label>
            测试模型
            <select
              disabled={!currentProfile}
              value={selectedTestModel}
              onChange={(event) => setSelectedTestModel(event.target.value)}
            >
              {modelOptions.length === 0 ? (
                <option value="">{currentProfile ? "未发现模型，先获取模型列表" : "未选择配置"}</option>
              ) : (
                modelOptions.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))
              )}
            </select>
          </label>
          <label>
            测试内容
            <textarea
              disabled={!currentProfile}
              value={testPrompt}
              onChange={(event) => setTestPrompt(event.target.value)}
              rows={3}
            />
          </label>
        </div>
      </div>

      <div className="diagnosis-guide" aria-label="可判断错误类型">
        <div className="diagnosis-guide-head">
          <strong>可判断的错误类型</strong>
          <span>只有拿不到 HTTP 响应时才会归为网络/代理；拿到状态码后按返回内容继续细分。</span>
        </div>
        <div className="diagnosis-chip-grid">
          {diagnosisGuide.map((item) => (
            <span className="diagnosis-chip" key={item.label}>
              <strong>{item.label}</strong>
              <em>{item.text}</em>
            </span>
          ))}
        </div>
      </div>

      {candidates.length > 0 && (
        <div className="candidate-list">
          <span>候选目录</span>
          {candidates.map((candidate) => (
            <button key={candidate} onClick={() => setConfigPath(candidate)} type="button">
              {candidate}
            </button>
          ))}
        </div>
      )}

      {profiles.length > 0 && (
        <div className="cc-category-tabs" aria-label="CC Switch 分类">
          {categories.map((category) => {
            const count = profiles.filter((item) => normalizeAppType(item.appType) === category.id).length;
            return (
              <button
                className={activeCategory === category.id ? "active" : ""}
                key={category.id}
                onClick={() => {
                  setActiveCategory(category.id);
                  const first = profiles.find((item) => normalizeAppType(item.appType) === category.id);
                  if (first) {
                    setSelectedProfile(first.id);
                    setTestDetail(null);
                    setModelListDetail(null);
                  }
                }}
                type="button"
              >
                <span>{category.mark}</span>
                <strong>{category.label}</strong>
                <em>{count}</em>
              </button>
            );
          })}
        </div>
      )}

      <div className="profile-list">
        {profiles.length === 0 ? (
          <p className="empty-copy">扫描后会显示从 CC Switch 配置文件里解析出的 profile、endpoint 和模型信息。</p>
        ) : filteredProfiles.length === 0 ? (
          <p className="empty-copy">当前分类没有配置。</p>
        ) : (
          filteredProfiles.map((item) => (
            <button
              className={`profile-row ${selectedProfile === item.id ? "selected" : ""}`}
              key={item.id}
              onClick={() => {
                setSelectedProfile(item.id);
                setTestDetail(null);
                setModelListDetail(null);
              }}
              type="button"
            >
              <span className="provider-avatar">{getProviderInitial(item.name)}</span>
              <div className="provider-main">
                <strong>{item.name}</strong>
                <a href={item.endpoint || undefined} onClick={(event) => event.preventDefault()}>
                  {item.endpoint || "未配置地址"}
                </a>
              </div>
              <div className="provider-meta">
                {item.isCurrent && <span className="status-pill current">当前</span>}
                {item.sourceKind === "codex-config" && <span className="status-pill current">config.toml</span>}
                <span className="status-pill">{item.hasSecret ? "有密钥" : "无密钥"}</span>
                {item.wireApi && <span className="status-pill">{item.wireApi}</span>}
                <span className="status-pill">{item.model}</span>
              </div>
              <em>{shortenPath(item.sourceFile)}</em>
            </button>
          ))
        )}
      </div>

      <ConnectionDetail
        detail={testDetail}
        modelListDetail={modelListDetail}
        selectedProfile={currentProfile}
      />
    </section>
  );
}

function ConnectionDetail({
  detail,
  modelListDetail,
  selectedProfile,
}: {
  detail: TestResponse | null;
  modelListDetail: ModelListResponse | null;
  selectedProfile?: CcSwitchProfile;
}) {
  const profile = detail?.profile ?? modelListDetail?.profile ?? selectedProfile;
  const models = modelListDetail?.models ?? [];
  const latestDiagnosis = modelListDetail?.diagnosis ?? detail?.diagnosis;
  const latestOk = Boolean(modelListDetail?.ok || detail?.ok);
  const requestText = detail?.request
    ? [
        `${detail.request.method} ${detail.testUrl ?? detail.request.url}`,
        `protocol: ${detail.request.wireApi}`,
        `proxy: ${detail.proxyUrl || "direct"}`,
        detail.request.body ? formatJson(detail.request.body) : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "点击测试连接后显示";
  const modelFetchText = modelListDetail?.attempts?.length
    ? modelListDetail.attempts
        .map((attempt, index) => {
          const status = attempt.status ? `HTTP ${attempt.status}` : attempt.error || "无响应";
          const proxy = attempt.proxyUrl ? ` proxy=${attempt.proxyUrl}` : "";
          return `${index + 1}. ${attempt.ok ? "OK" : "FAIL"} ${status} ${attempt.elapsedMs}ms${proxy}\n   ${attempt.url}`;
        })
        .join("\n")
    : "点击获取模型列表后显示";
  const responseText =
    detail?.responsePreview ||
    modelListDetail?.responsePreview ||
    detail?.error ||
    modelListDetail?.error ||
    "暂无响应";
  const assistantText = detail?.assistantText?.trim();

  return (
    <section className="connection-detail">
      <div className="section-title">
        <div>
          <h3>测试输出</h3>
          <p>只保留实际请求、响应和必要配置，方便对照 CC Switch。</p>
        </div>
        <span className={`sync-badge ${detail || modelListDetail ? (latestOk ? "ok" : "error") : "idle"}`}>
          {latestDiagnosis?.label ?? (detail || modelListDetail ? "请求失败" : "等待测试")}
        </span>
      </div>
      {!profile ? (
        <p className="empty-copy">选择一个配置后，这里会显示实际 URL、密钥、模型列表接口和请求结果。</p>
      ) : (
        <div className="request-output">
          <div className="request-summary">
            <span>
              <small>配置</small>
              <strong>{profile.name}</strong>
            </span>
            <span>
              <small>分类</small>
              <strong>{profile.appType}</strong>
            </span>
            <span>
              <small>模型</small>
              <strong>{profile.model}</strong>
            </span>
            <span>
              <small>鉴权</small>
              <strong>{profile.authSource ?? profile.authScheme ?? "配置文件"}</strong>
            </span>
            <span className="wide">
              <small>Base URL</small>
              <strong>{profile.endpoint || "未配置"}</strong>
            </span>
            <span className="wide">
              <small>API Key</small>
              <strong>{profile.secret ?? profile.secretPreview ?? "未发现"}</strong>
            </span>
          </div>

          <div className="request-block">
            <div>
              <h4>测试请求</h4>
              <code>{requestText}</code>
            </div>
            <div>
              <h4>模型列表请求</h4>
              <code>{modelFetchText}</code>
            </div>
          </div>

          <div className="response-block">
            <div className="response-meta">
              <span>测试：{detail ? `${detail.status ?? "无状态"} · ${detail.elapsedMs ?? "-"}ms` : "未测试"}</span>
              <span>模型列表：{modelListDetail ? `${modelListDetail.status ?? "无状态"} · ${models.length} 个` : "未获取"}</span>
              <span>代理：{modelListDetail?.proxyUrl ?? detail?.proxyUrl ?? "direct"}</span>
            </div>
            <div className="assistant-reply">
              <h4>模型回复</h4>
              <p>{assistantText || "测试成功后这里显示模型返回的正文。"}</p>
            </div>
            <h4>原始响应</h4>
            <code>{responseText}</code>
          </div>

          {models.length > 0 && (
            <div className="model-list-box">
              <div className="model-list-head">
                <span>可用模型</span>
                <strong>{models.length}</strong>
              </div>
              <div className="model-chip-list">
                {models.map((model) => (
                  <span className="model-chip" key={model.id} title={model.ownedBy ?? model.id}>
                    {model.id}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function formatJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-line">
      <span>{label}</span>
      <code>{value}</code>
    </div>
  );
}

function chooseCategory(profiles: CcSwitchProfile[], current: string) {
  if (profiles.some((item) => normalizeAppType(item.appType) === current)) return current;
  return (
    ccSwitchCategories.find((category) =>
      profiles.some((item) => normalizeAppType(item.appType) === category.id),
    )?.id ?? normalizeAppType(profiles[0]?.appType)
  );
}

function normalizeAppType(value?: string) {
  return value?.trim() || "external";
}

function getProviderInitial(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "?";
  const ascii = trimmed.match(/[A-Za-z0-9]+/)?.[0];
  return (ascii ?? trimmed.slice(0, 1)).slice(0, 2).toUpperCase();
}

function shortenPath(value: string) {
  const home = "/Users/";
  if (!value.includes(home)) return value;
  const parts = value.split("/");
  return parts.length > 5 ? `~/.../${parts.slice(-3).join("/")}` : value;
}

function HomeEntryView({
  projectCount,
  fileBookCount,
  markdownCount,
  openNovelShelf,
  openSettings,
  openCodexArt,
  openSkillManager,
}: {
  projectCount: number;
  fileBookCount: number;
  markdownCount: number;
  openNovelShelf: () => void;
  openSettings: () => void;
  openCodexArt: () => void;
  openSkillManager: () => void;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Home"
        title="workspace-ZK"
        description="集中管理本机 AI 工作上下文。Session 与 Skill 是当前主线，GitHub 项目协作正在规划中。"
      />

      <div className="home-section-stack">
        <section className="home-entry-section">
          <div className="home-section-head">
            <span className="entry-icon">
              <LayoutDashboard size={22} />
            </span>
            <div>
              <p className="eyebrow">Functions</p>
              <h3>功能性内容</h3>
            </div>
          </div>
          <div className="home-entry-grid">
            <button className="home-entry-card tone-red" onClick={openNovelShelf} type="button">
              <span className="entry-icon">
                <BookOpenText size={22} />
              </span>
              <span className="module-status">已启用</span>
              <strong>小说管理</strong>
              <p>进入书架后再选择具体作品，阅读、大纲、人物和剧情线都放在单本书内部。</p>
              <span className="entry-meta">
                <b>{projectCount} 本作品</b>
                <b>{fileBookCount} 本文件书目</b>
                <b>{markdownCount} 个 Markdown</b>
              </span>
            </button>
            <article className="home-entry-card muted">
              <span className="entry-icon">
                <GitBranch size={22} />
              </span>
              <span className="module-status">待开发</span>
              <strong>GitHub 项目管理</strong>
              <p>计划通过本机 gh 登录态管理仓库、Issue、PR、Actions 和 Projects，不额外保存 Token。</p>
              <span className="entry-meta">
                <b>路线图已确定</b>
              </span>
            </article>
          </div>
        </section>

        <section className="home-entry-section">
          <div className="home-section-head">
            <span className="entry-icon">
              <Settings2 size={22} />
            </span>
            <div>
              <p className="eyebrow">Settings</p>
              <h3>配置性内容</h3>
            </div>
          </div>
          <div className="home-entry-grid">
            <button className="home-entry-card tone-teal" onClick={openSettings} type="button">
              <span className="entry-icon">
                <Settings2 size={22} />
              </span>
              <span className="module-status">已启用</span>
              <strong>配置设置</strong>
              <p>管理 C-Switch 配置源、模型连接测试和外部配置同步。</p>
              <span className="entry-meta">
                <b>C-Switch</b>
                <b>模型测试</b>
              </span>
            </button>

            <button className="home-entry-card tone-violet" onClick={openCodexArt} type="button">
              <span className="entry-icon">
                <TerminalIcon size={22} />
              </span>
              <span className="module-status">已启用</span>
              <strong>Codex 会话管理</strong>
              <p>查看全局 Codex session，用关键词或下拉筛选快速找到要恢复的会话 ID。</p>
              <span className="entry-meta">
                <b>全局 session</b>
                <b>复制 resume</b>
              </span>
            </button>

            <button className="home-entry-card tone-gold" onClick={openSkillManager} type="button">
              <span className="entry-icon">
                <Sparkles size={22} />
              </span>
              <span className="module-status">已启用</span>
              <strong>Skill 管理</strong>
              <p>扫描 Codex、Claude 和项目 skill 目录，查看原文、识别重复来源并删除用户 skill。</p>
              <span className="entry-meta">
                <b>真实目录</b>
                <b>查看 / 删除</b>
              </span>
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

function CodexArtManagerView({ returnHome }: { returnHome: () => void }) {
  const [sessions, setSessions] = useState<CodexSessionSummary[]>([]);
  const [query, setQuery] = useState("");
  const [pathFilter, setPathFilter] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [checkedSessionIds, setCheckedSessionIds] = useState<string[]>([]);
  const [editingSessionId, setEditingSessionId] = useState("");
  const [editingThreadName, setEditingThreadName] = useState("");
  const [status, setStatus] = useState("读取 Codex session");
  const [scannedAt, setScannedAt] = useState("");
  const sessionRowRefs = useRef(new Map<string, HTMLElement>());

  const applySessionsPayload = (
    payload: CodexSessionIndexResponse,
    fallbackSessions: CodexSessionSummary[],
    options: { clearSelected?: boolean } = {},
  ) => {
    const nextSessions = payload.sessions ?? fallbackSessions;
    setSessions(nextSessions);
    setScannedAt(payload.scannedAt ?? new Date().toISOString());
    setSelectedSessionId((current) => {
      if (options.clearSelected) return "";
      if (current && nextSessions.some((session) => session.id === current)) return current;
      return nextSessions[0]?.id || "";
    });
    setCheckedSessionIds((current) => current.filter((id) => nextSessions.some((session) => session.id === id)));
    return nextSessions;
  };

  const loadSessions = async (options: { clearSelected?: boolean } = {}) => {
    setStatus("读取 Codex session");
    try {
      const response = await fetch("/api/codex/sessions");
      const payload = (await response.json()) as CodexSessionIndexResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "读取失败");
      const nextSessions = applySessionsPayload(payload, [], options);
      setStatus(`已读取 ${nextSessions.length} 个 Codex session`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "读取 Codex session 失败");
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const pathFilteredSessions = useMemo(() => {
    if (!pathFilter) return sessions;
    return sessions.filter((session) => getCodexSessionPathLabel(session) === pathFilter);
  }, [pathFilter, sessions]);
  const queryMatchedSessions = useMemo(() => {
    return pathFilteredSessions.filter((session) => matchesCodexSessionQuery(session, query));
  }, [pathFilteredSessions, query]);
  const visibleSessions = queryMatchedSessions;
  const pathOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const session of sessions) {
      const label = getCodexSessionPathLabel(session);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "zh-CN"));
  }, [sessions]);
  const uniqueCwdCount = new Set(sessions.map((session) => session.cwd).filter(Boolean)).size;
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const visibleSessionIds = visibleSessions.map((session) => session.id);
  const checkedVisibleCount = visibleSessionIds.filter((id) => checkedSessionIds.includes(id)).length;
  const allVisibleChecked = visibleSessionIds.length > 0 && checkedVisibleCount === visibleSessionIds.length;
  const checkedSessions = sessions.filter((session) => checkedSessionIds.includes(session.id));

  useEffect(() => {
    if (!selectedSessionId) return;
    if (!visibleSessions.some((session) => session.id === selectedSessionId)) return;
    sessionRowRefs.current.get(selectedSessionId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selectedSessionId, visibleSessions]);

  const copyText = async (value: string, success: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(success);
    } catch {
      setStatus("复制失败，可以手动选中文本复制");
    }
  };

  const selectSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
  };

  const resetGlobalScan = async () => {
    setQuery("");
    setPathFilter("");
    setSelectedSessionId("");
    setCheckedSessionIds([]);
    await loadSessions({ clearSelected: true });
  };

  const deleteSession = async (session: CodexSessionSummary) => {
    const confirmed = window.confirm(
      `删除这个 Codex session 的本地文件？\n\n${session.threadName}\n${session.id}\n\n删除后不能在这里 resume 这个会话。`,
    );
    if (!confirmed) return;
    setStatus(`正在删除 ${session.id}`);
    try {
      const response = await fetch("/api/codex/sessions/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id }),
      });
      const payload = (await response.json()) as CodexSessionDeleteResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "删除失败");
      applySessionsPayload(payload, sessions.filter((item) => item.id !== session.id));
      setStatus(
        `已删除 ${payload.deleted?.deletedFiles.length ?? 0} 个本地文件，清理 ${payload.deleted?.removedIndexEntries ?? 0} 条索引`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "删除 Codex session 失败");
    }
  };

  const toggleCheckedSession = (sessionId: string) => {
    setCheckedSessionIds((current) =>
      current.includes(sessionId) ? current.filter((id) => id !== sessionId) : [...current, sessionId],
    );
  };

  const selectVisibleSessions = () => {
    setCheckedSessionIds((current) => [...new Set([...current, ...visibleSessionIds])]);
  };

  const clearCheckedSessions = () => {
    setCheckedSessionIds([]);
  };

  const startRenameSession = (session: CodexSessionSummary) => {
    setEditingSessionId(session.id);
    setEditingThreadName(session.threadName);
  };

  const cancelRenameSession = () => {
    setEditingSessionId("");
    setEditingThreadName("");
  };

  const saveRenameSession = async (session: CodexSessionSummary) => {
    const nextName = editingThreadName.trim();
    if (!nextName) {
      setStatus("会话名字不能为空");
      return;
    }
    setStatus(`正在改名 ${session.id}`);
    try {
      const response = await fetch("/api/codex/sessions/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, threadName: nextName }),
      });
      const payload = (await response.json()) as CodexSessionRenameResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "改名失败");
      applySessionsPayload(
        payload,
        sessions.map((item) => (item.id === session.id ? { ...item, threadName: nextName } : item)),
      );
      cancelRenameSession();
      setStatus(`已改名：${payload.renamed?.threadName ?? nextName}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "修改 Codex session 名字失败");
    }
  };

  const deleteCheckedSessions = async () => {
    if (checkedSessions.length === 0) {
      setStatus("先勾选要删除的 Codex session");
      return;
    }
    const preview = checkedSessions
      .slice(0, 6)
      .map((session) => `- ${session.threadName} (${session.id})`)
      .join("\n");
    const more = checkedSessions.length > 6 ? `\n- 另外 ${checkedSessions.length - 6} 个` : "";
    const confirmed = window.confirm(
      `批量删除 ${checkedSessions.length} 个 Codex session 的本地文件？\n\n${preview}${more}\n\n删除后不能在这里 resume 这些会话。`,
    );
    if (!confirmed) return;
    setStatus(`正在批量删除 ${checkedSessions.length} 个 Codex session`);
    try {
      const response = await fetch("/api/codex/sessions/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionIds: checkedSessions.map((session) => session.id) }),
      });
      const payload = (await response.json()) as CodexSessionDeleteResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "批量删除失败");
      const deletedIds = new Set(checkedSessions.map((session) => session.id));
      applySessionsPayload(payload, sessions.filter((session) => !deletedIds.has(session.id)));
      setStatus(
        `已批量删除 ${payload.deleted?.deletedFiles.length ?? 0} 个本地文件，清理 ${payload.deleted?.removedIndexEntries ?? 0} 条索引`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "批量删除 Codex session 失败");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Codex Sessions"
        title="Codex 会话管理"
        description="这里读取全局 Codex session。可以用关键词匹配标题、路径或 ID，也可以从下拉候选里直接选择。"
        action={
          <div className="header-actions">
            <button className="ghost-action" onClick={returnHome} type="button">
              <ArrowLeft size={16} />
              返回主页
            </button>
            <button className="primary-action" onClick={() => void loadSessions()} type="button">
              <RefreshCw size={16} />
              刷新
            </button>
          </div>
        }
      />

      <div className="codex-art-stats">
        <article>
          <span>全部 session</span>
          <strong>{sessions.length}</strong>
        </article>
        <article>
          <span>匹配结果</span>
          <strong>{visibleSessions.length}</strong>
        </article>
        <article>
          <span>工作路径</span>
          <strong>{uniqueCwdCount}</strong>
        </article>
        <article>
          <span>更新时间</span>
          <strong>{scannedAt ? formatCodexDate(scannedAt) : "未读取"}</strong>
        </article>
      </div>

      <section className="codex-art-panel">
        <div className="codex-art-toolbar">
          <div className="codex-search-row">
            <label>
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="输入关键词匹配标题、路径或 session id"
              />
            </label>
            <button className="primary-action" onClick={() => void resetGlobalScan()} type="button">
              <RefreshCw size={16} />
              全局重新扫描
            </button>
          </div>

          <div className="codex-filter-row">
            <CodexSessionPicker
              sessions={visibleSessions}
              selectedSessionId={selectedSessionId}
              onSelect={(sessionId) => {
                if (sessionId) selectSession(sessionId);
              }}
            />
            <select
              aria-label="按工作路径筛选 Codex session"
              className="codex-path-filter"
              value={pathFilter}
              onChange={(event) => {
                setPathFilter(event.target.value);
              }}
            >
              <option value="">全部路径 ({sessions.length})</option>
              {pathOptions.map(([cwd, count]) => (
                <option key={cwd} value={cwd}>
                  {cwd} ({count})
                </option>
              ))}
            </select>
          </div>

          <div className="codex-bulk-actions">
            <button className="ghost-action" disabled={visibleSessions.length === 0} onClick={selectVisibleSessions} type="button">
              {allVisibleChecked ? "已全选匹配" : "全选匹配"}
            </button>
            <button className="ghost-action" disabled={checkedSessionIds.length === 0} onClick={clearCheckedSessions} type="button">
              清空选择
            </button>
            <button className="danger-action" disabled={checkedSessionIds.length === 0} onClick={() => void deleteCheckedSessions()} type="button">
              <Trash2 size={15} />
              删除已选 {checkedSessionIds.length}
            </button>
          </div>
        </div>

        <div className="codex-art-status">
          <span>
            {checkedSessionIds.length > 0
                ? `已选择 ${checkedSessionIds.length} 个 · ${status}`
                : status}
          </span>
          <code>{selectedSession ? buildCodexSlashResumeCommand(selectedSession) : "/resume <session-id>"}</code>
        </div>

        {selectedSession && (
          <div className="codex-selected-session">
            <div>
              <span>当前选择</span>
              <strong>{selectedSession.threadName}</strong>
              <code>{selectedSession.id}</code>
            </div>
            <div className="codex-selected-actions">
              <button
                className="ghost-action"
                onClick={() => copyText(buildCodexSlashResumeCommand(selectedSession), "已复制当前选择的 /resume 指令")}
                type="button"
              >
                复制 /resume
              </button>
              <button
                className="primary-action"
                onClick={() => copyText(buildCodexResumeCommand(selectedSession), "已复制当前选择的终端 resume 命令")}
                type="button"
              >
                复制终端命令
              </button>
            </div>
          </div>
        )}

        <div className="codex-session-list">
          {visibleSessions.length === 0 ? (
            <div className="empty-state compact">
              <TerminalIcon size={22} />
              <strong>没有匹配的 session</strong>
              <p>清空搜索条件，或换一个标题、路径、ID 关键词。</p>
            </div>
          ) : (
            visibleSessions.map((session) => {
              const resumeCommand = buildCodexResumeCommand(session);
              const slashResumeCommand = buildCodexSlashResumeCommand(session);
              return (
                <article
                  className={`codex-session-row ${selectedSessionId === session.id ? "selected" : ""}`}
                  key={session.id}
                  onClick={() => selectSession(session.id)}
                  ref={(node) => {
                    if (node) sessionRowRefs.current.set(session.id, node);
                    else sessionRowRefs.current.delete(session.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") selectSession(session.id);
                  }}
                >
                  <label className="codex-session-check" aria-label={`选择 ${session.threadName}`}>
                    <input
                      checked={checkedSessionIds.includes(session.id)}
                      onChange={() => toggleCheckedSession(session.id)}
                      onClick={(event) => event.stopPropagation()}
                      type="checkbox"
                    />
                  </label>
                  <div className="codex-session-main">
                    <span className="codex-session-kicker">
                      Codex session
                      <em>{formatCodexDate(session.updatedAt)}</em>
                    </span>
                    {editingSessionId === session.id ? (
                      <div className="codex-session-rename">
                        <input
                          autoFocus
                          onChange={(event) => setEditingThreadName(event.target.value)}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => {
                            event.stopPropagation();
                            if (event.key === "Enter") void saveRenameSession(session);
                            if (event.key === "Escape") cancelRenameSession();
                          }}
                          value={editingThreadName}
                        />
                        <button className="primary-action" onClick={(event) => {
                          event.stopPropagation();
                          void saveRenameSession(session);
                        }} type="button">
                          保存
                        </button>
                        <button className="ghost-action" onClick={(event) => {
                          event.stopPropagation();
                          cancelRenameSession();
                        }} type="button">
                          取消
                        </button>
                      </div>
                    ) : (
                      <strong>{session.threadName}</strong>
                    )}
                    <code>{session.id}</code>
                    <small>{session.cwd ?? "未记录工作路径"}</small>
                  </div>
                  <div className="codex-session-actions">
                    <button
                      className="ghost-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        startRenameSession(session);
                      }}
                      type="button"
                    >
                      改名
                    </button>
                    <button
                      className="ghost-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        void copyText(session.id, "已复制 session id");
                      }}
                      type="button"
                    >
                      复制 id
                    </button>
                    <button
                      className="ghost-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        void copyText(slashResumeCommand, "已复制 /resume 指令");
                      }}
                      type="button"
                    >
                      复制 /resume
                    </button>
                    <button
                      className="primary-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        void copyText(resumeCommand, "已复制终端 resume 命令");
                      }}
                      type="button"
                    >
                      复制终端
                    </button>
                    <button
                      className="danger-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        void deleteSession(session);
                      }}
                      type="button"
                      title="删除这个 Codex session 的本地文件和索引记录。"
                    >
                      <Trash2 size={15} />
                      删除
                    </button>
                  </div>
                  <div className="codex-resume-commands">
                    <code>
                      <span>终端</span>
                      {resumeCommand}
                    </code>
                    <code>
                      <span>/resume</span>
                      {slashResumeCommand}
                    </code>
                  </div>
                </article>
              );
            })
          )}
        </div>

      </section>
    </>
  );
}

function SkillManagerView({ returnHome }: { returnHome: () => void }) {
  const [roots, setRoots] = useState<SkillRootSummary[]>([]);
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [stats, setStats] = useState<SkillScanResponse["stats"]>();
  const [query, setQuery] = useState("");
  const [rootFilter, setRootFilter] = useState("");
  const [projectRootFilter, setProjectRootFilter] = useState("");
  const [duplicateOnly, setDuplicateOnly] = useState(false);
  const [status, setStatus] = useState("读取 skill 目录");
  const [scannedAt, setScannedAt] = useState("");
  const [selectedSkillKey, setSelectedSkillKey] = useState("");
  const [skillDetail, setSkillDetail] = useState<SkillDetailResponse | null>(null);
  const [skillDetailStatus, setSkillDetailStatus] = useState("选择 skill 查看详情");
  const skillRowRefs = useRef(new Map<string, HTMLElement>());

  const loadSkills = async () => {
    setStatus("扫描真实 skill 目录");
    try {
      const response = await fetch("/api/skills/scan");
      const payload = (await response.json()) as SkillScanResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "扫描失败");
      const nextSkills = payload.skills ?? [];
      setRoots(payload.roots ?? []);
      setSkills(nextSkills);
      setStats(payload.stats);
      setScannedAt(payload.scannedAt ?? new Date().toISOString());
      setSelectedSkillKey((current) =>
        current && nextSkills.some((skill) => getSkillKey(skill) === current) ? current : "",
      );
      setStatus(`已读取 ${nextSkills.length} 个 skill`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "读取 skill 失败");
    }
  };

  const selectSkill = (skill: SkillSummary) => {
    setSelectedSkillKey(getSkillKey(skill));
  };

  useEffect(() => {
    void loadSkills();
  }, []);

  const rootOptions = useMemo(
    () => roots,
    [roots],
  );
  const sourceOptions = useMemo(() => {
    const grouped = new Map<
      string,
      { id: string; label: string; client: string; scope: string; roots: SkillRootSummary[]; skillCount: number }
    >();
    for (const root of rootOptions) {
      const id = getSkillSourceId(root);
      const current = grouped.get(id) ?? {
        id,
        label: `${root.client} · ${root.scope}`,
        client: root.client,
        scope: root.scope,
        roots: [],
        skillCount: 0,
      };
      current.roots.push(root);
      current.skillCount += root.skillCount;
      grouped.set(id, current);
    }
    return [...grouped.values()];
  }, [rootOptions]);
  const duplicateGroups = useMemo(() => {
    const groups = new Map<string, SkillSummary[]>();
    for (const skill of skills) {
      const key = skill.name.toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), skill]);
    }
    return [...groups.entries()]
      .filter(([, items]) => items.length > 1)
      .sort((a, b) => a[0].localeCompare(b[0], "zh-CN"));
  }, [skills]);
  const selectedSource = sourceOptions.find((source) => source.id === rootFilter);
  const sourceRoots = selectedSource?.roots ?? rootOptions;
  const sourceIsProject = sourceRoots.some((root) => root.scope === "项目");
  const selectedProjectRoot = sourceRoots.find((root) => root.id === projectRootFilter);
  const selectedProjectPath = selectedProjectRoot ? getSkillProjectPath(selectedProjectRoot) : "";
  const effectiveRootIds = useMemo(() => {
    if (!rootFilter) return new Set(rootOptions.map((root) => root.id));
    if (!sourceIsProject || !selectedProjectRoot) return new Set(sourceRoots.map((root) => root.id));
    return new Set(
      sourceRoots
        .filter((root) => isSameOrChildProjectPath(selectedProjectPath, getSkillProjectPath(root)))
        .map((root) => root.id),
    );
  }, [rootFilter, rootOptions, selectedProjectPath, selectedProjectRoot, sourceIsProject, sourceRoots]);
  const visibleSkills = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return skills.filter((skill) => {
      if (!effectiveRootIds.has(skill.rootId)) return false;
      if (duplicateOnly && !skill.isDuplicate) return false;
      if (!needle) return true;
      return [skill.name, skill.description, skill.client, skill.scope, skill.path, skill.format]
        .join("\n")
        .toLowerCase()
        .includes(needle);
    });
  }, [duplicateOnly, effectiveRootIds, query, skills]);
  const selectedSkill = useMemo(
    () => skills.find((skill) => getSkillKey(skill) === selectedSkillKey),
    [selectedSkillKey, skills],
  );
  const selectedSkillPath = selectedSkill?.path ?? "";
  const selectedSkillSelectValue = visibleSkills.some((skill) => getSkillKey(skill) === selectedSkillKey) ? selectedSkillKey : "";
  const selectedRoot = selectedProjectRoot ?? (sourceRoots.length === 1 ? sourceRoots[0] : undefined);

  useEffect(() => {
    if (!selectedSkillKey) return;
    if (!visibleSkills.some((skill) => getSkillKey(skill) === selectedSkillKey)) return;
    skillRowRefs.current.get(selectedSkillKey)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selectedSkillKey, visibleSkills]);

  useEffect(() => {
    setProjectRootFilter("");
  }, [rootFilter]);

  useEffect(() => {
    if (!selectedSkillPath) {
      setSkillDetail(null);
      setSkillDetailStatus("选择 skill 查看详情");
      return;
    }

    let cancelled = false;
    const loadSkillDetail = async () => {
      setSkillDetail(null);
      setSkillDetailStatus("读取 skill 原文");
      try {
        const response = await fetch("/api/skills/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: selectedSkillPath }),
        });
        const payload = (await response.json()) as SkillDetailResponse;
        if (!response.ok || payload.error) throw new Error(payload.error ?? "读取失败");
        if (!cancelled) {
          setSkillDetail(payload);
          setSkillDetailStatus(`已读取 ${payload.skill?.name ?? selectedSkill?.name ?? "skill"}`);
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : "读取 skill 失败";
          setSkillDetail(null);
          setSkillDetailStatus(`读取失败：${message}`);
        }
      }
    };

    void loadSkillDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedSkill?.name, selectedSkillPath]);
  const skillDetailMarkdown =
    skillDetail?.markdown ?? (skillDetailStatus === "读取 skill 原文" ? "正在读取 SKILL.md..." : skillDetailStatus);

  const deleteSelectedSkill = async (skill: SkillSummary) => {
    if (skill.rootId === "global-codex-system") {
      setStatus("系统内置 skill 不可删除");
      return;
    }
    if (!window.confirm(`删除这个 skill？\n\n${skill.name}\n${skill.path}\n\n目录型 skill 会连同整个 skill 文件夹一起删除。`)) {
      return;
    }

    setStatus(`正在删除 ${skill.name}`);
    try {
      const response = await fetch("/api/skills/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: skill.path }),
      });
      const payload = (await response.json()) as SkillDeleteResponse;
      if (!response.ok || payload.error) throw new Error(payload.error ?? "删除失败");
      const nextSkills = payload.skills ?? skills.filter((item) => getSkillKey(item) !== getSkillKey(skill));
      setRoots(payload.roots ?? roots);
      setSkills(nextSkills);
      setStats(payload.stats);
      setScannedAt(payload.scannedAt ?? new Date().toISOString());
      setSelectedSkillKey("");
      setSkillDetail(null);
      setSkillDetailStatus("选择 skill 查看详情");
      setStatus(`已删除 skill：${skill.name}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "删除 skill 失败");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Skills"
        title="Skill 管理"
        description="扫描 Codex、Claude 和项目 skill 目录，查看来源与原文，并安全清理不再需要的用户 skill。"
        action={
          <div className="header-actions">
            <button className="ghost-action" onClick={returnHome} type="button">
              <ArrowLeft size={16} />
              返回主页
            </button>
            <button className="primary-action" onClick={() => void loadSkills()} type="button">
              <RefreshCw size={16} />
              刷新
            </button>
          </div>
        }
      />

      <div className="codex-art-stats skill-stats">
        <article>
          <span>全部 skill</span>
          <strong>{stats?.skillCount ?? skills.length}</strong>
        </article>
        <article>
          <span>已存在目录</span>
          <strong>{stats?.existingRootCount ?? roots.filter((root) => root.exists).length}</strong>
        </article>
        <article>
          <span>同名重复组</span>
          <strong>{stats?.duplicateGroupCount ?? duplicateGroups.length}</strong>
        </article>
        <article>
          <span>扫描时间</span>
          <strong>{scannedAt ? formatCodexDate(scannedAt) : "未读取"}</strong>
        </article>
      </div>

      <section className="skill-manager-panel">
        <div className="skill-toolbar">
          <div className="skill-search-row">
            <label>
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索 skill 名称、描述、路径或客户端"
              />
            </label>
            <button
              className={`ghost-action ${duplicateOnly ? "active" : ""}`}
              onClick={() => setDuplicateOnly((value) => !value)}
              type="button"
            >
              <GitBranch size={15} />
              {duplicateOnly ? "显示全部" : "只看重复"}
            </button>
          </div>

          <div className="skill-filter-row">
            <select className="skill-source-select" value={rootFilter} onChange={(event) => setRootFilter(event.target.value)}>
              <option value="">全部来源 ({skills.length})</option>
              {sourceOptions.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.label} · {source.skillCount}
                </option>
              ))}
            </select>
            {sourceIsProject && (
              <select
                className="skill-project-select"
                value={projectRootFilter}
                onChange={(event) => setProjectRootFilter(event.target.value)}
              >
                <option value="">全部项目路径 ({sourceRoots.reduce((count, root) => count + root.skillCount, 0)})</option>
                {sourceRoots.map((root) => (
                  <option key={root.id} value={root.id}>
                    {getSkillProjectPath(root)} · {root.skillCount}
                  </option>
                ))}
              </select>
            )}
            <select
              className="skill-picker"
              value={selectedSkillSelectValue}
              onChange={(event) => {
                const nextSkill = skills.find((skill) => getSkillKey(skill) === event.target.value);
                if (nextSkill) selectSkill(nextSkill);
              }}
            >
              <option value="">选择 skill 查看详情 ({visibleSkills.length})</option>
              {visibleSkills.map((skill) => (
                <option key={getSkillKey(skill)} value={getSkillKey(skill)}>
                  {skill.name} · {skill.client} · {skill.scope}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="codex-art-status">
          <span>{status}</span>
          <code>Codex: ~/.codex/skills · Claude: ~/.claude/skills · 项目: .codex/.claude</code>
        </div>

        <div className="skill-source-card">
          <span className="skill-root-mark">{selectedRoot ? selectedRoot.client.slice(0, 2).toUpperCase() : "ALL"}</span>
          <div>
            <span>当前来源</span>
            <strong>
              {sourceIsProject && selectedProjectRoot
                ? `${selectedProjectRoot.client} · ${getSkillProjectPath(selectedProjectRoot)}`
                : selectedSource?.label ?? "全部来源"}
            </strong>
            <p>
              {sourceIsProject
                ? "父路径 skill 会被其子路径项目继承；子路径 skill 只服务自己和自己的下级，兄弟路径不能互相使用。"
                : selectedRoot?.note ?? "当前展示所有已扫描 skill。选择一个来源后，下面只显示那个来源里的 skill。"}
            </p>
            <code>{selectedRoot?.path ?? (sourceIsProject ? "请选择具体项目路径" : "全部已扫描 skill 来源")}</code>
          </div>
          <div className="skill-source-meta">
            <span>{visibleSkills.length} 个匹配</span>
            <span>{selectedRoot?.skillCount ?? selectedSource?.skillCount ?? skills.length} 个 skill</span>
            <span>
              {selectedRoot
                ? selectedRoot.exists
                  ? selectedRoot.active
                    ? "活跃来源"
                    : "只读/备份"
                  : "目录不存在"
                : sourceIsProject
                  ? "项目来源"
                  : "混合来源"}
            </span>
          </div>
        </div>

        <div className="skill-layout">
          <section className="skill-list skill-list-panel">
            <div className="section-title">
              <div>
                <h3>Skill 列表</h3>
                <p>{visibleSkills.length} 个匹配项。重复 skill 不自动合并，方便你判断全局和项目来源。</p>
              </div>
              <span className="status-pill">{duplicateGroups.length} 组重复</span>
            </div>

            {duplicateGroups.length > 0 && !rootFilter && !query && (
              <div className="skill-duplicate-strip">
                {duplicateGroups.slice(0, 8).map(([name, items]) => (
                  <span key={name}>
                    {name} · {items.length}
                  </span>
                ))}
              </div>
            )}

            {visibleSkills.length === 0 ? (
              <div className="empty-state compact">
                <Sparkles size={22} />
                <strong>没有匹配的 skill</strong>
                <p>清空来源、关键词或重复项筛选后再看。</p>
              </div>
            ) : (
              visibleSkills.map((skill) => {
                const skillKey = getSkillKey(skill);
                return (
                  <div
                    className="skill-row-shell"
                    key={skillKey}
                    ref={(node) => {
                      if (node) skillRowRefs.current.set(skillKey, node);
                      else skillRowRefs.current.delete(skillKey);
                    }}
                  >
                    <article
                      className={`skill-row ${skill.isDuplicate ? "duplicate" : ""} ${
                        selectedSkillKey === skillKey ? "selected" : ""
                      }`}
                      onClick={() => selectSkill(skill)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") selectSkill(skill);
                      }}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="skill-row-head">
                        <span>{skill.client} · {skill.scope}</span>
                        <div>
                          <em>{skill.format}</em>
                          {skill.version && <em>v{skill.version}</em>}
                          {skill.isDuplicate && <em>同名 {skill.duplicateCount} 份</em>}
                        </div>
                      </div>
                      <strong>{skill.name}</strong>
                      <p>{skill.description || "这个 skill 没有写 description。"}</p>
                      <code>{skill.path}</code>
                      <div className="skill-row-meta">
                        <span>{formatBytes(skill.bytes)}</span>
                        <span>{formatCodexDate(skill.mtime)}</span>
                        <span>{skill.active ? "活跃来源" : "只读/备份来源"}</span>
                      </div>
                    </article>

                    {selectedSkillKey === skillKey && (
                      <aside className="skill-detail-panel skill-detail-drawer">
                        <div className="section-title">
                          <div>
                            <h3>Skill 详情</h3>
                            <p>{skillDetailStatus}</p>
                          </div>
                          {skill.rootId === "global-codex-system" ? (
                            <span className="status-pill">系统内置 skill 不可删除</span>
                          ) : (
                            <button className="danger-action" onClick={() => void deleteSelectedSkill(skill)} type="button">
                              <Trash2 size={15} />
                              删除 skill
                            </button>
                          )}
                        </div>

                        <div className="skill-detail-content">
                          <div className="skill-detail-head">
                            <span>{skill.client} · {skill.scope}</span>
                            <strong>{skill.name}</strong>
                            <p>{skill.description || "这个 skill 没有写 description。"}</p>
                          </div>
                          <div className="skill-detail-meta">
                            <span>{skill.format}</span>
                            {skill.version && <span>v{skill.version}</span>}
                            <span>{formatBytes(skill.bytes)}</span>
                            <span>{formatCodexDate(skill.mtime)}</span>
                            <span>{skill.active ? "活跃来源" : "只读/备份来源"}</span>
                            {skill.isDuplicate && <span>同名 {skill.duplicateCount} 份</span>}
                          </div>
                          <code className="skill-detail-path">{skill.path}</code>
                          <pre>{skillDetailMarkdown}</pre>
                        </div>
                      </aside>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      </section>
    </>
  );
}

function SettingsView({ returnHome }: { returnHome: () => void }) {
  return (
    <>
      <PageHeader
        eyebrow="Configuration"
        title="配置设置"
        description="这里只管理外部 C-Switch 配置同步和连接测试；它不属于任何具体作品。"
        action={
          <button className="ghost-action" onClick={returnHome} type="button">
            <ArrowLeft size={16} />
            返回主页
          </button>
        }
      />
      <CcSwitchSyncPanel />
    </>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <Icon size={19} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function ActionRow({
  icon: Icon,
  title,
  body,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  body: string;
  onClick: () => void;
}) {
  return (
    <button className="action-row" onClick={onClick} type="button">
      <Icon size={18} />
      <span>
        <strong>{title}</strong>
        <small>{body}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

function StatusLine({ label, state, good = false }: { label: string; state: string; good?: boolean }) {
  return (
    <div className="status-line">
      <span>{label}</span>
      <strong className={good ? "good" : ""}>{state}</strong>
    </div>
  );
}

function Segmented({
  icon: Icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="segmented-block">
      <span>
        <Icon size={16} />
        {label}
      </span>
      <div className="segmented">
        {options.map(([id, text]) => (
          <button className={value === id ? "active" : ""} key={id} onClick={() => onChange(id)} type="button">
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export default App;
