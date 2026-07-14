export type AppScope = "home" | "novel";
export type ViewId =
  | "bookshelf"
  | "reader"
  | "editor"
  | "plot"
  | "outline"
  | "characters"
  | "archive"
  | "publish"
  | "settings"
  | "codex-art"
  | "skill-manager"
  | "overview"
  | "world";
export type Density = "compact" | "comfortable";
export type Theme = "paper" | "night";
export type FontMode = "system" | "editorial" | "mono";

export type Project = {
  id: string;
  title: string;
  genre: string;
  status: string;
  words: number;
  progress: number;
  tags: string[];
  updated: string;
  pitch: string;
  premise?: string;
  leads?: string;
  audience?: string;
  workspacePath?: string;
};

export type Chapter = {
  id: string;
  volume: string;
  title: string;
  scenes: string[];
  state: "待规划" | "结构中" | "可扩写";
  summary?: string;
  focus?: string;
  hook?: string;
  body?: string[];
};

export type WorldCard = {
  id: string;
  kind: "character" | "faction" | "rule" | "timeline";
  title: string;
  meta: string;
  body: string;
};

export type PublishAdapter = {
  id: string;
  name: string;
  state: string;
  auth: string;
  risk: string;
  url?: string;
};

export type PublishJob = {
  id: string;
  adapterId: string;
  projectId: string;
  chapterId: string;
  status: "待确认" | "已排队" | "校验通过";
  createdAt: string;
};
