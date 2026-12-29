import {
  BUILTIN_EDITORIAL_TEMPLATES,
  cloneTemplateSnapshot,
  validateTemplateConfig,
  type EditorialTemplateConfig,
} from '../lib/editorialTemplates';

/**
 * Persistence layer for Editorial Templates & per-article independent snapshots.
 *
 * IMPORTANT CONSTRAINT:
 * Zero Supabase tables/columns/RLS/policies are modified. Custom templates and per-article
 * snapshots are stored in browser localStorage with explicit readback verification before
 * any save/delete/duplicate reports success. Export/import JSON lets editors back up or move
 * their custom template library between devices.
 */

const CUSTOM_TEMPLATES_PREFIX = 'almasaha_editorial_templates_v1:';
const SHARED_TEMPLATES_KEY = `${CUSTOM_TEMPLATES_PREFIX}shared`;
const SNAPSHOT_MAP_KEY = 'almasaha_article_template_snapshots_v1';

export interface TemplatePersistResult<T = EditorialTemplateConfig> {
  ok: boolean;
  data?: T;
  error?: string;
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function userKey(userId?: string | null): string {
  const safe = (userId || '').trim();
  return safe ? `${CUSTOM_TEMPLATES_PREFIX}${safe}` : SHARED_TEMPLATES_KEY;
}

function readJsonList(key: string): EditorialTemplateConfig[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(validateTemplateConfig).map((t) => cloneTemplateSnapshot(t));
  } catch {
    return [];
  }
}

function writeJsonListVerified(key: string, items: EditorialTemplateConfig[]): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const payload = JSON.stringify(items);
    storage.setItem(key, payload);
    const readback = storage.getItem(key);
    if (readback !== payload) return false;
    const verified = JSON.parse(readback);
    return Array.isArray(verified) && verified.length === items.length;
  } catch {
    return false;
  }
}

/**
 * Returns all built-in templates plus custom templates saved for this editor (and shared list).
 */
export function loadTemplateLibrary(userId?: string | null): EditorialTemplateConfig[] {
  const builtins = BUILTIN_EDITORIAL_TEMPLATES.map((t) => cloneTemplateSnapshot(t));
  const customById = new Map<string, EditorialTemplateConfig>();

  for (const item of readJsonList(SHARED_TEMPLATES_KEY)) {
    if (!item.isBuiltin) customById.set(item.id, item);
  }
  if (userId) {
    for (const item of readJsonList(userKey(userId))) {
      if (!item.isBuiltin) customById.set(item.id, item);
    }
  }

  return [
    ...Array.from(customById.values()).sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    ),
    ...builtins,
  ];
}

export function loadCustomTemplatesOnly(userId?: string | null): EditorialTemplateConfig[] {
  return readJsonList(userKey(userId)).filter((t) => !t.isBuiltin);
}

/**
 * Saves a new or updated custom template with explicit localStorage readback verification.
 * Never mutates built-in templates.
 */
export function saveCustomTemplate(
  template: EditorialTemplateConfig,
  userId?: string | null
): TemplatePersistResult {
  const name = template.name.trim();
  if (name.length < 2) {
    return { ok: false, error: 'يرجى كتابة اسم واضح للقالب (حرفان على الأقل).' };
  }
  if (template.isBuiltin) {
    return { ok: false, error: 'لا يمكن تعديل القالب الأساسي مباشرةً؛ أنشئ نسخة مخصّصة أولاً.' };
  }

  const now = new Date().toISOString();
  const key = userKey(userId);
  const existing = readJsonList(key);
  const normalized = cloneTemplateSnapshot(template, {
    id: template.id.startsWith('tpl-builtin-')
      ? `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : template.id,
    name,
    description: (template.description || '').trim(),
    isBuiltin: false,
    createdBy: template.createdBy ?? userId ?? null,
    createdAt: template.createdAt || now,
    updatedAt: now,
  });

  const idx = existing.findIndex((t) => t.id === normalized.id);
  const next = idx >= 0
    ? existing.map((t, i) => (i === idx ? normalized : t))
    : [normalized, ...existing];

  if (!writeJsonListVerified(key, next)) {
    return {
      ok: false,
      error: 'تعذّر تأكيد حفظ القالب في تخزين المتصفح. تحقّق من المساحة المتاحة وأعد المحاولة.',
    };
  }

  return { ok: true, data: cloneTemplateSnapshot(normalized) };
}

export function duplicateTemplate(
  source: EditorialTemplateConfig,
  userId?: string | null,
  customName?: string
): TemplatePersistResult {
  const now = new Date().toISOString();
  const copy = cloneTemplateSnapshot(source, {
    id: `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: customName?.trim() || `${source.name} (نسخة)`,
    isBuiltin: false,
    createdBy: userId ?? null,
    createdAt: now,
    updatedAt: now,
  });
  return saveCustomTemplate(copy, userId);
}

export function deleteCustomTemplate(
  templateId: string,
  userId?: string | null
): TemplatePersistResult<null> {
  const key = userKey(userId);
  const existing = readJsonList(key);
  const next = existing.filter((t) => t.id !== templateId);
  if (next.length === existing.length) {
    return { ok: false, error: 'القالب غير موجود ضمن قوالبك المخصّصة.' };
  }
  if (!writeJsonListVerified(key, next)) {
    return { ok: false, error: 'تعذّر تأكيد حذف القالب من تخزين المتصفح.' };
  }
  return { ok: true, data: null };
}

export function exportTemplatesJson(userId?: string | null): string {
  const custom = loadCustomTemplatesOnly(userId);
  return JSON.stringify(
    {
      format: 'almasaha-editorial-templates-v1',
      exportedAt: new Date().toISOString(),
      templates: custom,
    },
    null,
    2
  );
}

export function importTemplatesJson(
  jsonText: string,
  userId?: string | null
): TemplatePersistResult<number> {
  try {
    const parsed = JSON.parse(jsonText);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.templates)
      ? parsed.templates
      : null;
    if (!list) {
      return { ok: false, error: 'صيغة الملف غير صالحة لاستيراد القوالب.' };
    }
    const valid = list.filter(validateTemplateConfig);
    if (valid.length === 0) {
      return { ok: false, error: 'لا توجد قوالب صالحة داخل الملف.' };
    }

    const key = userKey(userId);
    const existing = readJsonList(key);
    const map = new Map(existing.map((t) => [t.id, t]));
    const now = new Date().toISOString();

    for (const rawTpl of valid) {
      const id = rawTpl.isBuiltin
        ? `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : rawTpl.id;
      map.set(
        id,
        cloneTemplateSnapshot(rawTpl, {
          id,
          isBuiltin: false,
          createdBy: userId ?? rawTpl.createdBy ?? null,
          updatedAt: now,
        })
      );
    }

    const merged = Array.from(map.values());
    if (!writeJsonListVerified(key, merged)) {
      return { ok: false, error: 'تعذّر تأكيد حفظ القوالب المستوردة.' };
    }
    return { ok: true, data: valid.length };
  } catch {
    return { ok: false, error: 'تعذّر قراءة ملف JSON.' };
  }
}

/* -------------------------------------------------------------------------- */
/* Independent Per-Article / Per-Poem Template Snapshots                      */
/* -------------------------------------------------------------------------- */

interface SnapshotMapRecord {
  [key: string]: EditorialTemplateConfig;
}

function readSnapshotMap(): SnapshotMapRecord {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(SNAPSHOT_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as SnapshotMapRecord;
  } catch {
    return {};
  }
}

function writeSnapshotMapVerified(map: SnapshotMapRecord): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const payload = JSON.stringify(map);
    storage.setItem(SNAPSHOT_MAP_KEY, payload);
    return storage.getItem(SNAPSHOT_MAP_KEY) === payload;
  } catch {
    return false;
  }
}

/**
 * Saves an independent snapshot for an article/poem keyed by ID and optional slug.
 * Never alters any template in the library.
 */
export function saveArticleTemplateSnapshot(
  keys: { id?: string | null; slug?: string | null },
  snapshot: EditorialTemplateConfig
): TemplatePersistResult {
  const cleanKeys = [
    keys.id?.trim() ? `id:${keys.id.trim()}` : null,
    keys.slug?.trim() ? `slug:${keys.slug.trim()}` : null,
  ].filter(Boolean) as string[];

  if (cleanKeys.length === 0) {
    return { ok: false, error: 'لا يوجد معرّف صالح لربط القالب بالمادة.' };
  }

  const independent = cloneTemplateSnapshot(snapshot, {
    isBuiltin: false,
    updatedAt: new Date().toISOString(),
  });

  const map = readSnapshotMap();
  for (const k of cleanKeys) {
    map[k] = independent;
  }

  if (!writeSnapshotMapVerified(map)) {
    return { ok: false, error: 'تعذّر حفظ نسخة القالب المستقلة لهذه المادة في المتصفح.' };
  }

  return { ok: true, data: cloneTemplateSnapshot(independent) };
}

export function getArticleTemplateSnapshot(
  articleId?: string | null,
  slug?: string | null
): EditorialTemplateConfig | null {
  const map = readSnapshotMap();
  const byId = articleId?.trim() ? map[`id:${articleId.trim()}`] : undefined;
  const candidate = byId ?? (slug?.trim() ? map[`slug:${slug.trim()}`] : undefined);
  return validateTemplateConfig(candidate) ? cloneTemplateSnapshot(candidate) : null;
}

export function clearArticleTemplateSnapshot(keys: {
  id?: string | null;
  slug?: string | null;
}): boolean {
  const map = readSnapshotMap();
  let changed = false;
  if (keys.id?.trim() && map[`id:${keys.id.trim()}`]) {
    delete map[`id:${keys.id.trim()}`];
    changed = true;
  }
  if (keys.slug?.trim() && map[`slug:${keys.slug.trim()}`]) {
    delete map[`slug:${keys.slug.trim()}`];
    changed = true;
  }
  return changed ? writeSnapshotMapVerified(map) : true;
}
