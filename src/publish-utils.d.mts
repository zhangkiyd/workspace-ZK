export type PublishMetadata = {
  bookTitle: string;
  audience: string;
  tags: string[];
  protagonists: string[];
  summary: string;
  sellingPoint: string;
};

export function parsePublishMetadata(markdown: string): PublishMetadata;

export function createPublishJob(input: {
  adapterId: string;
  projectId: string;
  chapterId: string;
  now?: Date;
}): {
  id: string;
  adapterId: string;
  projectId: string;
  chapterId: string;
  status: "待确认";
  createdAt: string;
};

export function buildPublishChapterBody(paragraphs: string[]): string;

export function getPublishableChapters<T extends { volume?: string; body?: string[] }>(chapters: T[]): T[];

export function getPublishChapterLabel(
  chapter: { title?: string; focus?: string },
  fallbackIndex: number,
): string;

export function getPublishChapterTitle(title: string): string;

export function resolveStoryDocForSection<T extends { path: string; section: string }>(
  docs: T[],
  activeSection: string,
  selectedPath: string,
): T | undefined;
