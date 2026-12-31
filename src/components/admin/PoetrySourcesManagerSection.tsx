import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  POETRY_SOURCES_REGISTRY,
  POETRY_SOURCE_GROUP_LABELS,
  getEffectiveSourceUrl,
  getPoetrySourcesSummary,
  isPoetrySourceEnabled,
  type PoetrySourceDefinition,
  type PoetrySourceGroup,
  type PoetrySourceHealthResult,
  type PoetrySourcesPrefsMap,
} from '../../lib/poetrySourcesRegistry';
import {
  fetchPoetrySourcesApi,
  probePoetrySourcesApi,
  savePoetrySourcesPrefsApi,
} from '../../services/encyclopediaService';
import {
  AdminButton,
  AdminNotice,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

type FilterGroup = 'all' | PoetrySourceGroup | 'pending_or_protected';

function getHealthBadge(
  def: PoetrySourceDefinition,
  health?: PoetrySourceHealthResult
): { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' } {
  if (health) {
    if (health.status === 'available') return { label: 'API متصلة وتستجيب', tone: 'success' };
    if (health.status === 'public_reachable') return { label: 'متاح علنياً', tone: 'info' };
    if (health.status === 'protected_cloudflare') return { label: 'محمي (Cloudflare / 403)', tone: 'danger' };
    if (health.status === 'catalog_only') return { label: 'فهرس / مرجع توثيقي', tone: 'neutral' };
    if (health.status === 'needs_url_verification') return { label: 'يحتاج رابطاً موثّقاً', tone: 'warning' };
    if (health.status === 'degraded') return { label: 'متدهور / استجابة مقيّدة', tone: 'warning' };
    return { label: 'غير متاح حالياً', tone: 'danger' };
  }
  if (def.accessMethod === 'official_api') return { label: 'API مفتوحة (جاهز للفحص)', tone: 'info' };
  if (def.accessMethod === 'protected_no_api') return { label: 'محمي — بدون API', tone: 'danger' };
  if (def.accessMethod === 'needs_url_verification') return { label: 'يحتاج تحقق رابط', tone: 'warning' };
  if (def.accessMethod === 'catalog_only') return { label: 'فهرس / مرجع', tone: 'neutral' };
  return { label: 'بحث عام / مرجع', tone: 'neutral' };
}

export function PoetrySourcesManagerSection() {
  const [sources, setSources] = useState<ReadonlyArray<PoetrySourceDefinition>>(POETRY_SOURCES_REGISTRY);
  const [prefs, setPrefs] = useState<PoetrySourcesPrefsMap>({});
  const [healthMap, setHealthMap] = useState<Record<string, PoetrySourceHealthResult>>({});
  const [backend, setBackend] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<FilterGroup>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'error' | 'info'; text: string } | null>(null);

  const summary = useMemo(() => getPoetrySourcesSummary(), []);

  const loadSources = useCallback(async () => {
    setLoading(true);
    const res = await fetchPoetrySourcesApi();
    setLoading(false);
    if (!res.ok) {
      setNotice({
        tone: 'warning',
        text: res.error || 'تعذّر جلب إعدادات المصادر من الخادم — تُعرض القائمة القياسية حالياً.',
      });
      return;
    }
    if (res.sources.length > 0) setSources(res.sources);
    setPrefs(res.prefs || {});
    setBackend(res.backend || null);
    const drafts: Record<string, string> = {};
    for (const [id, p] of Object.entries(res.prefs || {})) {
      if (p.verifiedUrl) drafts[id] = p.verifiedUrl;
    }
    setUrlDrafts(drafts);
    setDirty(false);
  }, []);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  const handleToggle = (def: PoetrySourceDefinition) => {
    const effectiveUrl = getEffectiveSourceUrl(def, prefs) || urlDrafts[def.id]?.trim();
    if (!effectiveUrl) {
      setNotice({
        tone: 'warning',
        text: `لا يمكن تفعيل «${def.name}» قبل إدخال رابط رسمي موثّق وحفظه.`,
      });
      return;
    }
    setPrefs((prev) => {
      const current = prev[def.id];
      const nextEnabled = !(current?.enabled ?? def.defaultEnabled);
      return {
        ...prev,
        [def.id]: {
          enabled: nextEnabled,
          priority: current?.priority ?? def.defaultPriority,
          ...(current?.verifiedUrl ? { verifiedUrl: current.verifiedUrl } : {}),
        },
      };
    });
    setDirty(true);
  };

  const handleUrlDraftChange = (id: string, value: string) => {
    setUrlDrafts((prev) => ({ ...prev, [id]: value }));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    const merged: PoetrySourcesPrefsMap = { ...prefs };
    for (const def of sources) {
      const draftUrl = urlDrafts[def.id]?.trim();
      const prev = merged[def.id];
      if (draftUrl) {
        merged[def.id] = {
          enabled: prev?.enabled ?? def.defaultEnabled,
          priority: prev?.priority ?? def.defaultPriority,
          verifiedUrl: draftUrl,
        };
      }
    }
    const res = await savePoetrySourcesPrefsApi(merged);
    setSaving(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر حفظ إعدادات المصادر.' });
      return;
    }
    if (res.prefs) setPrefs(res.prefs);
    setBackend(res.backend || null);
    setDirty(false);
    const warn = res.warnings && res.warnings.length > 0 ? ` · تنبيهات: ${res.warnings.join(' · ')}` : '';
    setNotice({
      tone: res.warnings && res.warnings.length > 0 ? 'warning' : 'success',
      text: `تم حفظ إعدادات مصادر الشعر (${res.backend === 'site_settings' ? 'قاعدة البيانات' : 'ذاكرة الخادم المؤقتة'}).${warn}`,
    });
  };

  const handleProbeAll = async () => {
    setProbing(true);
    setNotice(null);
    const res = await probePoetrySourcesApi();
    setProbing(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر تنفيذ الفحص الحي لمصادر الشعر.' });
      return;
    }
    const map: Record<string, PoetrySourceHealthResult> = {};
    for (const item of res.results) {
      map[item.id] = item;
    }
    setHealthMap(map);
    setCheckedAt(res.checkedAt || new Date().toISOString());
    const okApis = res.results.filter((r) => r.status === 'available').length;
    const reachable = res.results.filter((r) => r.status === 'public_reachable' || r.status === 'catalog_only').length;
    const protectedCount = res.results.filter((r) => r.status === 'protected_cloudflare').length;
    const unreachable = res.results.filter((r) => r.status === 'unreachable').length;
    setNotice({
      tone: 'success',
      text: `اكتمل الفحص الحي: ${okApis} API متصلة · ${reachable} موقع/فهرس متاح علنياً · ${protectedCount} محمي بـ Cloudflare/403 · ${unreachable} غير متاح حالياً.`,
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sources.filter((s) => {
      if (groupFilter === 'pending_or_protected') {
        if (s.accessMethod !== 'needs_url_verification' && s.accessMethod !== 'protected_no_api') return false;
      } else if (groupFilter !== 'all' && s.group !== groupFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.canonicalUrl || '').toLowerCase().includes(q) ||
        (s.alternateNames || []).some((n) => n.toLowerCase().includes(q)) ||
        (s.notes || '').toLowerCase().includes(q)
      );
    });
  }, [sources, groupFilter, search]);

  const enabledCount = useMemo(
    () => sources.filter((s) => isPoetrySourceEnabled(s.id, prefs)).length,
    [sources, prefs]
  );

  return (
    <div className="space-y-4" dir="rtl">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AdminStatCard label="إجمالي المصادر الفريدة (بعد الدمج)" value={summary.totalUnique} icon={<Globe className="w-4 h-4" />} />
        <AdminStatCard label="مفعّل حالياً" value={enabledCount} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
        <AdminStatCard label="مكررات تم دمجها" value={summary.mergedDuplicatesCount} tone="accent" icon={<Link2 className="w-4 h-4" />} />
        <AdminStatCard label="تحتاج رابطاً / محمية" value={summary.pendingVerification + summary.protectedNoApi} tone="warning" icon={<ShieldAlert className="w-4 h-4" />} />
      </div>

      <AdminSurface padding="sm" className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-[11.5px] text-ink-secondary leading-relaxed">
          تم دمج المواقع المكررة (<code className="font-mono">adab.com</code>، <code className="font-mono">diwan.tamimi.world</code>، <code className="font-mono">aldiwan.net</code>، <code className="font-mono">diwanlibrary.com</code>) مع الاحتفاظ بالروابط والأسماء البديلة.
          {backend === 'server_memory' && (
            <span className="text-amber-700 dark:text-amber-300 font-semibold mr-1">
              (وضع معاينة: التغييرات في ذاكرة الخادم حتى تفعيل متغيرات Supabase.)
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <AdminButton
            variant="secondary"
            size="sm"
            loading={saving}
            disabled={!dirty && !saving}
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={() => void handleSave()}
          >
            حفظ الإعدادات
          </AdminButton>
          <AdminButton
            variant="primary"
            size="sm"
            loading={probing}
            icon={probing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void handleProbeAll()}
          >
            فحص حي للجميع
          </AdminButton>
        </div>
      </AdminSurface>

      {notice && <AdminNotice tone={notice.tone} description={notice.text} />}
      {checkedAt && (
        <p className="text-[11px] text-ink-muted">
          آخر فحص حي من الخادم: {new Date(checkedAt).toLocaleString('ar-IQ')}
        </p>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <AdminSegmentedControl<FilterGroup>
          size="sm"
          ariaLabel="تصفية مجموعات مصادر الشعر"
          value={groupFilter}
          onChange={setGroupFilter}
          options={[
            { id: 'all', label: 'الكل', count: sources.length },
            { id: 'open_apis', label: 'APIs مفتوحة', count: summary.openApis },
            { id: 'poetry_sites', label: 'مواقع الشعر', count: summary.poetrySites },
            { id: 'libraries_archives', label: 'المكتبات والأرشيفات', count: summary.librariesArchives },
            { id: 'pending_or_protected', label: 'تحتاج رابط/محمية', count: summary.pendingVerification + summary.protectedNoApi },
          ]}
        />
        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو النطاق..."
            className="admin-input w-full h-9 pr-9 pl-3 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>جاري تحميل سجل مصادر الشعر...</span>
        </div>
      ) : (
        <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
          {filtered.map((def) => {
            const enabled = isPoetrySourceEnabled(def.id, prefs);
            const health = healthMap[def.id];
            const badge = getHealthBadge(def, health);
            const effectiveUrl = getEffectiveSourceUrl(def, prefs);
            const needsManualUrl = def.accessMethod === 'needs_url_verification' && !effectiveUrl;
            return (
              <div
                key={def.id}
                className="p-4 flex flex-col gap-2.5 hover:bg-[var(--admin-glass-hover)] transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{def.name}</span>
                      <AdminStatusLabel label={badge.label} tone={badge.tone} />
                      {health?.httpStatus && (
                        <span className="text-[11px] font-mono text-ink-muted">HTTP {health.httpStatus}</span>
                      )}
                      {typeof health?.latencyMs === 'number' && (
                        <span className="text-[11px] tabular-nums text-ink-muted">{health.latencyMs}ms</span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {[
                        POETRY_SOURCE_GROUP_LABELS[def.group],
                        def.language === 'ar' ? 'عربي' : def.language === 'en' ? 'إنجليزي' : 'متعدد اللغات',
                        def.hasLiveConnector ? 'موصّل آلي نشط' : 'مرجع / يحتاج موصّلاً مخصّصاً',
                        def.alternateNames?.length ? `أسماء مدمجة: ${def.alternateNames.join('، ')}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {def.originalUrls && def.originalUrls.length > 1 && (
                      <p className="text-[10.5px] font-mono text-ink-muted" dir="ltr">
                        Merged URLs: {def.originalUrls.join(' | ')}
                      </p>
                    )}
                    {(health?.note || def.notes) && (
                      <p className="text-[11px] text-ink-secondary leading-relaxed">
                        {health?.note || def.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {effectiveUrl && (
                      <a
                        href={effectiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--admin-glass-border)] text-[11px] font-semibold text-ink-secondary hover:text-accent whitespace-nowrap"
                      >
                        <span>زيارة</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggle(def)}
                      className={`h-8 px-3 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                        enabled
                          ? 'bg-accent/10 text-accent border-accent/25'
                          : 'bg-[var(--admin-subtle-bg)] text-ink-muted border-[var(--admin-glass-border)]'
                      }`}
                    >
                      {enabled ? 'مفعّل' : 'معطّل'}
                    </button>
                  </div>
                </div>

                {def.accessMethod === 'needs_url_verification' && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{needsManualUrl ? 'أدخل الرابط الرسمي الموثّق:' : 'رابط موثّق:'}</span>
                    </span>
                    <input
                      type="url"
                      dir="ltr"
                      value={urlDrafts[def.id] ?? prefs[def.id]?.verifiedUrl ?? ''}
                      onChange={(e) => handleUrlDraftChange(def.id, e.target.value)}
                      placeholder="https://..."
                      className="admin-input flex-1 h-8 px-2.5 text-xs text-left font-mono"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </AdminSurface>
      )}
    </div>
  );
}
