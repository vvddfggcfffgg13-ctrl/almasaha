import type { AudioSourceKind } from './mediaMeta';
import type { AudioWorkType } from './audioWorksConfig';

const DRAFTS_STORAGE_KEY = 'almasaha-admin-editor-drafts-v1';

export type EditorDraftKind = 'audio_work' | 'podcast_episode';

export interface AudioWorkDraftFields {
  title: string;
  slug: string;
  workType: AudioWorkType;
  poetName: string;
  performerName: string;
  composerName: string;
  guestName: string;
  productionYear: string;
  lyrics: string;
  description: string;
  coverUrl: string;
  videoUrl: string;
  showVideo: boolean;
  audioUrl: string;
  sourceKind: AudioSourceKind;
  method: 'link' | 'upload';
  audioFileName: string;
  audioFileSize: number;
  sourceName: string;
  sourceUrl: string;
  durationSeconds: number;
  publishedAt: string;
  isPublished: boolean;
  playerLogoId?: number;
  allowOfficialEmbed?: boolean;
  showSourceLink?: boolean;
}

export interface PodcastDraftFields {
  title: string;
  subtitle: string;
  description: string;
  showId: string;
  episodeNumber: string;
  publishedAt: string;
  durationSeconds: number;
  isPublished: boolean;
  coverUrl: string;
  videoUrl: string;
  showVideo: boolean;
  sourceMode: 'upload' | 'direct' | 'youtube' | 'soundcloud' | 'spotify';
  method: 'link' | 'upload';
  audioUrl: string;
  audioFileName: string;
  audioFileSize: number;
  sourceName: string;
  sourceUrl: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  coverAlt: string;
  coverCaption: string;
  playerLogoId?: number;
  allowOfficialEmbed?: boolean;
  showSourceLink?: boolean;
}

export interface SavedEditorDraft<T = AudioWorkDraftFields | PodcastDraftFields> {
  key: string;
  kind: EditorDraftKind;
  actorId: string;
  /** DB row id when editing an existing item, or null for a brand-new draft */
  targetId: string | null;
  /** Timestamp of the server record when editing began (prevents overwriting newer server edits) */
  serverSnapshotAt?: string | null;
  titlePreview: string;
  data: T;
  updatedAt: string;
  /** True only if the latest snapshot was confirmed saved to Supabase */
  syncedToServer: boolean;
}

function readAllDrafts(): Record<string, SavedEditorDraft> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SavedEditorDraft>) : {};
  } catch {
    return {};
  }
}

function writeAllDrafts(store: Record<string, SavedEditorDraft>): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function buildDraftKey(
  kind: EditorDraftKind,
  actorId: string,
  targetId?: string | null
): string {
  return `${kind}:${actorId || 'anon'}:${targetId || 'new'}`;
}

export function getEditorDraft<T>(
  kind: EditorDraftKind,
  actorId: string,
  targetId?: string | null
): SavedEditorDraft<T> | null {
  const key = buildDraftKey(kind, actorId, targetId);
  const store = readAllDrafts();
  const entry = store[key];
  return entry ? (entry as SavedEditorDraft<T>) : null;
}

export function saveEditorDraft<T>(params: {
  kind: EditorDraftKind;
  actorId: string;
  targetId?: string | null;
  serverSnapshotAt?: string | null;
  titlePreview: string;
  data: T;
  syncedToServer?: boolean;
}): SavedEditorDraft<T> | null {
  const key = buildDraftKey(params.kind, params.actorId, params.targetId);
  const entry: SavedEditorDraft<T> = {
    key,
    kind: params.kind,
    actorId: params.actorId || 'anon',
    targetId: params.targetId ?? null,
    serverSnapshotAt: params.serverSnapshotAt ?? null,
    titlePreview: params.titlePreview.trim() || 'مسودة بدون عنوان',
    data: params.data,
    updatedAt: new Date().toISOString(),
    syncedToServer: Boolean(params.syncedToServer),
  };
  const store = readAllDrafts();
  store[key] = entry as SavedEditorDraft;
  return writeAllDrafts(store) ? entry : null;
}

export function removeEditorDraft(
  kind: EditorDraftKind,
  actorId: string,
  targetId?: string | null
): void {
  const key = buildDraftKey(kind, actorId, targetId);
  const store = readAllDrafts();
  if (key in store) {
    delete store[key];
    writeAllDrafts(store);
  }
}

export function removeEditorDraftByKey(key: string): void {
  const store = readAllDrafts();
  if (key in store) {
    delete store[key];
    writeAllDrafts(store);
  }
}

export function listEditorDrafts(
  kind: EditorDraftKind,
  actorId: string
): SavedEditorDraft[] {
  const store = readAllDrafts();
  return Object.values(store)
    .filter((entry) => entry && entry.kind === kind && entry.actorId === (actorId || 'anon'))
    .sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''));
}

export function hasMeaningfulDraftContent(data: {
  title?: string;
  description?: string;
  audioUrl?: string;
  coverUrl?: string;
  videoUrl?: string;
  poetName?: string;
  performerName?: string;
  lyrics?: string;
  subtitle?: string;
}): boolean {
  return Boolean(
    data.title?.trim() ||
      data.description?.trim() ||
      data.audioUrl?.trim() ||
      data.coverUrl?.trim() ||
      data.videoUrl?.trim() ||
      data.poetName?.trim() ||
      data.performerName?.trim() ||
      data.lyrics?.trim() ||
      data.subtitle?.trim()
  );
}
