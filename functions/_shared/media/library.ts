/**
 * Persistent Founder Media & Rights Library (stored in Supabase `site_settings`
 * under `founder_media_library_v1`, RLS strictly limited to `public.is_founder()`).
 *
 * Keeps original files/URLs immutable and saves every image edit as a new version
 * inside `versions[]`. Falls back cleanly to an empty in-memory array when Supabase
 * credentials are not configured (never invents fake media records).
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import type {
  FounderMediaLibraryItem,
  ImageAdjustments,
  MediaAssetVersion,
} from '../../../src/lib/mediaStudioTypes.ts';

const LIBRARY_SETTING_KEY = 'founder_media_library_v1';
const MAX_LIBRARY_ITEMS = 250;

function getSupabaseConfig(env: AiRuntimeEnv): { url: string; key: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key };
}

function buildHeaders(env: AiRuntimeEnv, vaultAuth?: VaultAuthContext): Record<string, string> {
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  const bearer = serviceRole || vaultAuth?.accessToken || anonKey;
  return {
    apikey: apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

// In-memory store strictly scoped to the current process when Supabase is absent in local sandbox
let memoryLibraryFallback: FounderMediaLibraryItem[] = [];

export async function readFounderMediaLibrary(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<FounderMediaLibraryItem[]> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return [...memoryLibraryFallback];

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(LIBRARY_SETTING_KEY)}&select=value&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ value?: { items?: FounderMediaLibraryItem[] } }>;
    const items = rows?.[0]?.value?.items;
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function writeFounderMediaLibrary(
  env: AiRuntimeEnv,
  items: FounderMediaLibraryItem[],
  vaultAuth?: VaultAuthContext
): Promise<boolean> {
  const trimmed = items.slice(0, MAX_LIBRARY_ITEMS);
  const cfg = getSupabaseConfig(env);
  if (!cfg) {
    memoryLibraryFallback = trimmed;
    return true;
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: {
        ...buildHeaders(env, vaultAuth),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        key: LIBRARY_SETTING_KEY,
        value: { version: 1, updatedAt: new Date().toISOString(), items: trimmed },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function findMediaLibraryItemByHash(
  env: AiRuntimeEnv,
  contentHash: string,
  vaultAuth?: VaultAuthContext
): Promise<FounderMediaLibraryItem | null> {
  const cleanHash = (contentHash || '').trim().toLowerCase();
  if (!cleanHash) return null;
  const existing = await readFounderMediaLibrary(env, vaultAuth);
  return existing.find((item) => (item.contentHash || '').toLowerCase() === cleanHash) || null;
}

export async function addMediaLibraryItem(
  env: AiRuntimeEnv,
  input: Omit<FounderMediaLibraryItem, 'id' | 'versions' | 'createdAt' | 'updatedAt' | 'currentUrl'> & {
    currentUrl?: string;
  },
  vaultAuth?: VaultAuthContext
): Promise<FounderMediaLibraryItem> {
  const now = new Date().toISOString();
  const id = `med_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const originalVersion: MediaAssetVersion = {
    id: `ver_orig_${Date.now()}`,
    label: 'النسخة الأصلية',
    url: input.originalUrl,
    createdAt: now,
    width: input.width,
    height: input.height,
    isOriginal: true,
    isApproved: input.approvalStatus === 'approved',
  };

  const item: FounderMediaLibraryItem = {
    ...input,
    id,
    currentUrl: input.currentUrl || input.originalUrl,
    versions: [originalVersion],
    createdAt: now,
    updatedAt: now,
  };

  const existing = await readFounderMediaLibrary(env, vaultAuth);
  await writeFounderMediaLibrary(env, [item, ...existing], vaultAuth);
  return item;
}

export async function appendMediaLibraryVersion(
  env: AiRuntimeEnv,
  itemId: string,
  versionInput: {
    label: string;
    url: string;
    width?: number;
    height?: number;
    adjustments?: ImageAdjustments;
    approve?: boolean;
  },
  vaultAuth?: VaultAuthContext
): Promise<FounderMediaLibraryItem | null> {
  const items = await readFounderMediaLibrary(env, vaultAuth);
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) return null;

  const target = items[idx];
  const now = new Date().toISOString();
  const newVersion: MediaAssetVersion = {
    id: `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: versionInput.label || `نسخة معدّلة ${target.versions.length}`,
    url: versionInput.url,
    createdAt: now,
    width: versionInput.width,
    height: versionInput.height,
    adjustments: versionInput.adjustments,
    isOriginal: false,
    isApproved: Boolean(versionInput.approve),
  };

  // Never overwrite or remove original version
  const nextVersions = versionInput.approve
    ? [...target.versions.map((v) => ({ ...v, isApproved: false })), newVersion]
    : [...target.versions, newVersion];

  const updated: FounderMediaLibraryItem = {
    ...target,
    currentUrl: versionInput.url,
    thumbUrl: versionInput.url,
    approvalStatus: versionInput.approve ? 'approved' : target.approvalStatus,
    versions: nextVersions,
    updatedAt: now,
  };

  items[idx] = updated;
  await writeFounderMediaLibrary(env, items, vaultAuth);
  return updated;
}

export async function updateMediaLibraryItem(
  env: AiRuntimeEnv,
  itemId: string,
  patch: Partial<
    Pick<
      FounderMediaLibraryItem,
      | 'title'
      | 'description'
      | 'approvalStatus'
      | 'linkedContentId'
      | 'linkedContentType'
      | 'linkedContentTitle'
      | 'license'
      | 'attributionText'
      | 'rightsCategory'
    >
  > & { revertToVersionId?: string },
  vaultAuth?: VaultAuthContext
): Promise<FounderMediaLibraryItem | null> {
  const items = await readFounderMediaLibrary(env, vaultAuth);
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) return null;

  const target = items[idx];
  let currentUrl = target.currentUrl;
  let thumbUrl = target.thumbUrl;
  let versions = target.versions;

  if (patch.revertToVersionId) {
    const found = target.versions.find((v) => v.id === patch.revertToVersionId);
    if (found) {
      currentUrl = found.url;
      thumbUrl = found.url;
      versions = target.versions.map((v) => ({
        ...v,
        isApproved: v.id === found.id ? true : v.isApproved,
      }));
    }
  }

  const { revertToVersionId: _omit, ...safePatch } = patch;
  void _omit;

  const updated: FounderMediaLibraryItem = {
    ...target,
    ...safePatch,
    currentUrl,
    thumbUrl,
    versions,
    updatedAt: new Date().toISOString(),
  };

  items[idx] = updated;
  await writeFounderMediaLibrary(env, items, vaultAuth);
  return updated;
}

export async function deleteMediaLibraryItem(
  env: AiRuntimeEnv,
  itemId: string,
  vaultAuth?: VaultAuthContext
): Promise<boolean> {
  const items = await readFounderMediaLibrary(env, vaultAuth);
  const next = items.filter((i) => i.id !== itemId);
  if (next.length === items.length) return false;
  return writeFounderMediaLibrary(env, next, vaultAuth);
}
