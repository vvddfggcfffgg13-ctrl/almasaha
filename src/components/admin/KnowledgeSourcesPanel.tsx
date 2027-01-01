import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { SourceConnectorHealth } from '../../lib/encyclopediaConfig';
import {
  AdminButton,
  AdminNotice,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';
import { PoetrySourcesManagerSection } from './PoetrySourcesManagerSection';
import { ManualSourcesSection } from './ManualSourcesSection';

type SourceRegion = 'all' | 'arabic' | 'global';
type SourceConnectionKind = 'open_api' | 'api_key_optional' | 'api_key_required' | 'subscription' | 'catalog_only' | 'protected_no_api';

interface KnowledgeSourceEntry {
  id: string;
  name: string;
  region: 'arabic' | 'global';
  country: string;
  sourceType: string;
  specialty: string;
  websiteUrl: string;
  docsUrl?: string;
  connectionKind: SourceConnectionKind;
  connectionMethod: string;
  envVarName?: string;
  note?: string;
  /** Maps directly to live backend connector ID in probeMultiSourceHealth when applicable */
  liveConnectorId?: string;
}

const PREFS_KEY = 'almasaha_knowledge_source_prefs_v1';

interface SourcePref {
  enabled: boolean;
  priority: number;
}

const KNOWLEDGE_SOURCES: ReadonlyArray<KnowledgeSourceEntry> = [
  // ---------- Arabic & Iraqi Sources ----------
  {
    id: 'wikisource_ar',
    name: 'ويكي مصدر العربي (Arabic Wikisource)',
    region: 'arabic',
    country: 'دولي / عربي',
    sourceType: 'أرشيف نصوص مفتوحة',
    specialty: 'دواوين وقصائد كلاسيكية ونصوص عربية في الملك العام',
    websiteUrl: 'https://ar.wikisource.org',
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    connectionKind: 'open_api',
    connectionMethod: 'MediaWiki REST/Action API',
    liveConnectorId: 'wikisource_ar',
  },
  {
    id: 'wikipedia_ar',
    name: 'ويكيبيديا العربية (Arabic Wikipedia)',
    region: 'arabic',
    country: 'دولي / عربي',
    sourceType: 'موسوعة عامة مفتوحة',
    specialty: 'تراجم الشعراء والشخصيات العربية والعراقية والعالمية (CC BY-SA 4.0)',
    websiteUrl: 'https://ar.wikipedia.org',
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    connectionKind: 'open_api',
    connectionMethod: 'MediaWiki API',
    liveConnectorId: 'wikipedia_ar',
  },
  {
    id: 'babtain',
    name: 'معجم البابطين لشعراء العربية',
    region: 'arabic',
    country: 'الكويت',
    sourceType: 'معجم شعري متخصص',
    specialty: 'تراجم الشعراء العرب في القرنين التاسع عشر والعشرين ونماذجهم',
    websiteUrl: 'https://www.almoajam.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري يدوي (لا تتوفر واجهة JSON رسمية عامة)',
  },
  {
    id: 'hindawi',
    name: 'مؤسسة هنداوي',
    region: 'arabic',
    country: 'مصر / المملكة المتحدة',
    sourceType: 'مكتبة كتب مفتوحة',
    specialty: 'كتب ودواوين ومؤلفات عربية متاحة قانونياً للقراءة الحرة',
    websiteUrl: 'https://www.hindawi.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري (لا تتوفر واجهة API رسمية عامة)',
  },
  {
    id: 'iraqi_writers_union',
    name: 'الاتحاد العام للأدباء والكتّاب في العراق',
    region: 'arabic',
    country: 'العراق',
    sourceType: 'مؤسسة أدبية رسمية',
    specialty: 'الأدب والشعر العراقي المعاصر والسير الموثقة للأدباء',
    websiteUrl: 'https://www.iraqiwriters.com',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري رسمي (بدون واجهة API عامة)',
  },
  {
    id: 'iraqi_academy',
    name: 'المجمع العلمي العراقي',
    region: 'arabic',
    country: 'العراق',
    sourceType: 'مجمع علمي وأكاديمي',
    specialty: 'الدراسات التراثية واللغوية والتاريخية العراقية',
    websiteUrl: 'https://www.iraqacademy.iq',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع بحثي يدوي',
  },
  {
    id: 'arab_writers_union',
    name: 'الاتحاد العام للأدباء والكتّاب العرب',
    region: 'arabic',
    country: 'عربي مشترك',
    sourceType: 'اتحاد أدبي عربي',
    specialty: 'تراجم ومؤلفات الأدباء في العالم العربي',
    websiteUrl: 'https://www.awu.sy',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري يدوي',
  },
  {
    id: 'alsharekh',
    name: 'أرشيف الشارخ للمجلات الأدبية والثقافية العربية',
    region: 'arabic',
    country: 'الكويت / عربي',
    sourceType: 'أرشيف مجلات ثقافية',
    specialty: 'أعداد المجلات العربية التاريخية والمقالات والقصائد القديمة',
    websiteUrl: 'https://archive.alsharekh.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري وبحثي (لا تتوفر واجهة API عامة)',
  },
  {
    id: 'arab_encyclopedia',
    name: 'الموسوعة العربية',
    region: 'arabic',
    country: 'سوريا / عربي',
    sourceType: 'موسوعة مرجعية',
    specialty: 'مداخل محكّمة في الأدب والتاريخ والفلسفة والعلوم',
    websiteUrl: 'https://arab-ency.com.sy',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تحريري يدوي',
  },
  {
    id: 'qdl',
    name: 'مكتبة قطر الرقمية (Qatar Digital Library)',
    region: 'arabic',
    country: 'قطر / دولي',
    sourceType: 'مكتبة رقمية ومخطوطات',
    specialty: 'مخطوطات عربية وتاريخ العراق والخليج العربي والوثائق التاريخية',
    websiteUrl: 'https://www.qdl.qa',
    docsUrl: 'https://www.qdl.qa/en/using-archive',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع أرشيفي (IIIF/بحث مباشر)',
  },
  {
    id: 'aldiwan',
    name: 'الديوان (aldiwan.net)',
    region: 'arabic',
    country: 'عربي',
    sourceType: 'موسوعة شعرية تجارية',
    specialty: 'قصائد عربية — محمي بنظام Cloudflare ولا يوفّر API عامة',
    websiteUrl: 'https://www.aldiwan.net',
    connectionKind: 'protected_no_api',
    connectionMethod: 'غير قابل للسحب الآلي (HTTP 403 / حماية Cloudflare)',
    note: 'تلتزم المنصة بعدم تجاوز الحماية الآلية أو سحب النصوص دون إذن رسمي.',
  },
  {
    id: 'arabic_open_libraries',
    name: 'المكتبات الرقمية والجامعات العربية والعراقية',
    region: 'arabic',
    country: 'العراق / العالم العربي',
    sourceType: 'مكتبات جامعية',
    specialty: 'الفهارس الببليوغرافية والرسائل والمؤلفات المطبوعة',
    websiteUrl: 'https://www.iq.archive.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'فهرس مرجعي يدوي (لا يوجد API موحّد)',
    liveConnectorId: 'arabic_open_libraries',
  },

  // ---------- Global Sources ----------
  {
    id: 'wikidata',
    name: 'Wikidata SPARQL',
    region: 'global',
    country: 'دولي',
    sourceType: 'قاعدة معرفة مهيكلة',
    specialty: 'التحقق من الهويات وتواريخ الميلاد والوفاة والربط المرجعي (VIAF/ISNI)',
    websiteUrl: 'https://www.wikidata.org',
    docsUrl: 'https://www.wikidata.org/wiki/Wikidata:Data_access',
    connectionKind: 'open_api',
    connectionMethod: 'MediaWiki & SPARQL API',
    liveConnectorId: 'wikidata',
  },
  {
    id: 'wikipedia_en',
    name: 'English Wikipedia API',
    region: 'global',
    country: 'دولي',
    sourceType: 'موسوعة عامة مفتوحة',
    specialty: 'مراجعة البيانات التاريخية والأدبية للشخصيات العالمية',
    websiteUrl: 'https://en.wikipedia.org',
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    connectionKind: 'open_api',
    connectionMethod: 'MediaWiki API',
    liveConnectorId: 'wikipedia_en',
  },
  {
    id: 'wikisource_en',
    name: 'English Wikisource API',
    region: 'global',
    country: 'دولي',
    sourceType: 'أرشيف نصوص مفتوحة',
    specialty: 'قصائد ونصوص أدبية عالمية في الملك العام',
    websiteUrl: 'https://en.wikisource.org',
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    connectionKind: 'open_api',
    connectionMethod: 'MediaWiki API',
    liveConnectorId: 'wikisource_en',
  },
  {
    id: 'poetrydb',
    name: 'PoetryDB Open API',
    region: 'global',
    country: 'دولي',
    sourceType: 'واجهة شعر إنجليزي',
    specialty: 'قصائد عالمية كلاسيكية باللغة الإنجليزية',
    websiteUrl: 'https://poetrydb.org',
    docsUrl: 'https://github.com/thundercomb/poetrydb',
    connectionKind: 'open_api',
    connectionMethod: 'Public JSON API',
    liveConnectorId: 'poetrydb',
  },
  {
    id: 'openlibrary',
    name: 'Open Library API',
    region: 'global',
    country: 'دولي',
    sourceType: 'فهرس كتب عالمي',
    specialty: 'الكتب والدواوين المطبوعة وسنوات النشر الأولى',
    websiteUrl: 'https://openlibrary.org',
    docsUrl: 'https://openlibrary.org/developers/api',
    connectionKind: 'open_api',
    connectionMethod: 'Public JSON API',
    liveConnectorId: 'openlibrary',
  },
  {
    id: 'internet_archive',
    name: 'Internet Archive API',
    region: 'global',
    country: 'الولايات المتحدة / دولي',
    sourceType: 'أرشيف رقمي عالمي',
    specialty: 'مخطوطات، كتب تاريخية، ودواوين قديمة موثقة',
    websiteUrl: 'https://archive.org',
    docsUrl: 'https://archive.org/developers/',
    connectionKind: 'open_api',
    connectionMethod: 'Advanced Search JSON API',
    liveConnectorId: 'internet_archive',
  },
  {
    id: 'google_books',
    name: 'Google Books API',
    region: 'global',
    country: 'دولي',
    sourceType: 'فهرس كتب عالمي',
    specialty: 'التحقق من الإصدارات والكتب والدواوين (يعمل بحصة مجانية أو بمفتاح)',
    websiteUrl: 'https://books.google.com',
    docsUrl: 'https://developers.google.com/books/docs/v1/using',
    connectionKind: 'api_key_optional',
    connectionMethod: 'REST JSON API',
    envVarName: 'GOOGLE_BOOKS_API_KEY',
    liveConnectorId: 'google_books',
  },
  {
    id: 'gutendex',
    name: 'Project Gutenberg (Gutendex)',
    region: 'global',
    country: 'دولي',
    sourceType: 'كتب ملك عام',
    specialty: 'روائع الأدب العالمي والشعر في الملك العام',
    websiteUrl: 'https://www.gutenberg.org',
    docsUrl: 'https://gutendex.com',
    connectionKind: 'open_api',
    connectionMethod: 'Public JSON API',
    liveConnectorId: 'gutendex',
  },
  {
    id: 'loc',
    name: 'Library of Congress (مكتبة الكونغرس)',
    region: 'global',
    country: 'الولايات المتحدة',
    sourceType: 'مكتبة وطنية',
    specialty: 'الأعمال، الصور التاريخية، والسير العالمية الموثقة',
    websiteUrl: 'https://www.loc.gov',
    docsUrl: 'https://www.loc.gov/apis/',
    connectionKind: 'open_api',
    connectionMethod: 'LOC JSON API',
    liveConnectorId: 'loc',
  },
  {
    id: 'gallica',
    name: 'Gallica (المكتبة الوطنية الفرنسية BnF)',
    region: 'global',
    country: 'فرنسا',
    sourceType: 'مكتبة وطنية رقمية',
    specialty: 'مخطوطات وكتب وصور تاريخية عربية وعالمية',
    websiteUrl: 'https://gallica.bnf.fr',
    docsUrl: 'https://api.bnf.fr',
    connectionKind: 'open_api',
    connectionMethod: 'SRU XML API',
    liveConnectorId: 'gallica',
  },
  {
    id: 'hathitrust',
    name: 'HathiTrust Bibliographic API',
    region: 'global',
    country: 'الولايات المتحدة',
    sourceType: 'فهرس مكتبات بحثية',
    specialty: 'التحقق الببليوغرافي من الطبعات والكتب التاريخية',
    websiteUrl: 'https://www.hathitrust.org',
    docsUrl: 'https://www.hathitrust.org/member-libraries/resources-for-librarians/data-resources/bibliographic-api/',
    connectionKind: 'open_api',
    connectionMethod: 'Bibliographic JSON API',
    liveConnectorId: 'hathitrust',
  },
  {
    id: 'europeana',
    name: 'Europeana Search API',
    region: 'global',
    country: 'الاتحاد الأوروبي',
    sourceType: 'تراث ثقافي أوروبي',
    specialty: 'وثائق وصور وكتب ومخطوطات تاريخية من متاحف أوروبا',
    websiteUrl: 'https://www.europeana.eu',
    docsUrl: 'https://pro.europeana.eu/page/search',
    connectionKind: 'api_key_required',
    connectionMethod: 'REST JSON API (مفتاح خادم)',
    envVarName: 'EUROPEANA_API_KEY',
    liveConnectorId: 'europeana',
  },
  {
    id: 'smithsonian',
    name: 'Smithsonian Open Access API',
    region: 'global',
    country: 'الولايات المتحدة',
    sourceType: 'متاحف ومؤسسة بحثية',
    specialty: 'صور ومقتنيات تاريخية وثقافية مفتوحة الترخيص',
    websiteUrl: 'https://www.si.edu/openaccess',
    docsUrl: 'https://edan.si.edu/openaccess/apidocs/',
    connectionKind: 'api_key_required',
    connectionMethod: 'REST JSON API (مفتاح خادم)',
    envVarName: 'SMITHSONIAN_API_KEY',
    liveConnectorId: 'smithsonian',
  },
  {
    id: 'dpla',
    name: 'Digital Public Library of America (DPLA)',
    region: 'global',
    country: 'الولايات المتحدة',
    sourceType: 'مكتبة رقمية وطنية',
    specialty: 'كتب ومصادر أولية وصور تاريخية أمريكية وعالمية',
    websiteUrl: 'https://dp.la',
    docsUrl: 'https://pro.dp.la/developers/api-codex',
    connectionKind: 'api_key_required',
    connectionMethod: 'REST JSON API (مفتاح خادم)',
    envVarName: 'DPLA_API_KEY',
    liveConnectorId: 'dpla',
  },
  {
    id: 'worldcat',
    name: 'WorldCat Search API',
    region: 'global',
    country: 'دولي',
    sourceType: 'فهرس مكتبات عالمي',
    specialty: 'تحقق ببليوغرافي دولي موحد عبر آلاف المكتبات',
    websiteUrl: 'https://www.worldcat.org',
    docsUrl: 'https://developer.api.oclc.org',
    connectionKind: 'subscription',
    connectionMethod: 'OCLC API (يتطلب اشتراكاً ومفتاح خادم)',
    envVarName: 'WORLDCAT_API_KEY',
    liveConnectorId: 'worldcat',
  },
  {
    id: 'viaf',
    name: 'VIAF (الملف الدولي الاستنادي)',
    region: 'global',
    country: 'دولي',
    sourceType: 'معرّفات استنادية',
    specialty: 'منع الخلط بين الشخصيات والشعراء المتشابهين بالاسم',
    websiteUrl: 'https://viaf.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع استنادي (الربط يتم عبر معرّفات Wikidata)',
  },
  {
    id: 'isni',
    name: 'ISNI (المعرّف القياسي الدولي للأسماء)',
    region: 'global',
    country: 'دولي',
    sourceType: 'معرّفات استنادية',
    specialty: 'توثيق الهوية الفردية للمؤلفين والشعراء والفنانين',
    websiteUrl: 'https://isni.org',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع استنادي دولي',
  },
  {
    id: 'getty',
    name: 'Getty Research & Vocabularies',
    region: 'global',
    country: 'الولايات المتحدة / دولي',
    sourceType: 'مفردات فنية وأرشيف',
    specialty: 'توثيق الفنانين والتاريخ الثقافي والمواد البصرية',
    websiteUrl: 'https://www.getty.edu/research/',
    connectionKind: 'catalog_only',
    connectionMethod: 'مرجع تخصصي وبحثي',
  },
  {
    id: 'british_library',
    name: 'British Library Catalogs',
    region: 'global',
    country: 'المملكة المتحدة',
    sourceType: 'مكتبة وطنية',
    specialty: 'مخطوطات وكتب نادرة وفهارس تاريخية',
    websiteUrl: 'https://www.bl.uk',
    connectionKind: 'catalog_only',
    connectionMethod: 'فهرس مرجعي (لا يتوفر API عام دون اعتماد مؤسسي)',
    liveConnectorId: 'british_library',
  },
];

function loadPrefs(): Record<string, SourcePref> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SourcePref>;
  } catch {
    return {};
  }
}

export function KnowledgeSourcesPanel() {
  const [sectionTab, setSectionTab] = useState<'poetry' | 'manual' | 'general'>('poetry');
  const [region, setRegion] = useState<SourceRegion>('all');
  const [search, setSearch] = useState('');
  const [testing, setTesting] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [liveMap, setLiveMap] = useState<Record<string, SourceConnectorHealth>>({});
  const [testError, setTestError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<string, SourcePref>>(() => loadPrefs());

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota issues
    }
  }, [prefs]);

  const runLiveTest = useCallback(async () => {
    setTesting(true);
    setTestError(null);
    try {
      let token = '';
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        token = data.session?.access_token || '';
      }
      if (!token) {
        setTestError(
          'لاختبار الاتصال الحي بواجهات البحث من الخادم، يلزم تسجيل الدخول بحساب إداري فعّال مع ربط Supabase.'
        );
        return;
      }
      const res = await fetch('/api/encyclopedia/sources-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        connectors?: SourceConnectorHealth[];
        checkedAt?: string;
        error?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        setTestError(json?.error || `تعذّر فحص المصادر (HTTP ${res.status}).`);
        return;
      }

      const nextMap: Record<string, SourceConnectorHealth> = {};
      for (const c of json.connectors || []) {
        nextMap[c.id] = c;
      }
      setLiveMap(nextMap);
      setCheckedAt(json.checkedAt || new Date().toISOString());
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'تعذّر الاتصال بخادم فحص المصادر.');
    } finally {
      setTesting(false);
    }
  }, []);

  const getStatusDisplay = (src: KnowledgeSourceEntry): {
    label: string;
    tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
    latency?: number;
    note?: string;
  } => {
    if (src.connectionKind === 'protected_no_api') {
      return { label: 'محمي / لا يوجد API', tone: 'danger', note: src.note };
    }
    if (src.liveConnectorId && liveMap[src.liveConnectorId]) {
      const live = liveMap[src.liveConnectorId];
      if (live.status === 'available') {
        return { label: 'متصل', tone: 'success', latency: live.latencyMs, note: live.note };
      }
      if (live.status === 'needs_key') {
        return { label: 'يتطلب مفتاح API', tone: 'warning', note: live.note };
      }
      if (live.status === 'catalog_only') {
        return { label: 'مرجع تحريري فقط', tone: 'neutral', note: live.note };
      }
      return { label: 'غير متاح مؤقتاً', tone: 'danger', latency: live.latencyMs, note: live.note };
    }
    if (src.connectionKind === 'api_key_required') {
      return { label: 'يتطلب مفتاح API', tone: 'warning', note: src.envVarName ? `متغير الخادم: ${src.envVarName}` : undefined };
    }
    if (src.connectionKind === 'subscription') {
      return { label: 'يتطلب اشتراكاً', tone: 'warning', note: src.envVarName ? `متغير الخادم: ${src.envVarName}` : undefined };
    }
    if (src.connectionKind === 'catalog_only') {
      return { label: 'فهرس / مرجع تحريري', tone: 'neutral' };
    }
    return { label: 'جاهز للفحص الحي', tone: 'info' };
  };

  const toggleSource = (id: string) => {
    setPrefs((prev) => ({
      ...prev,
      [id]: {
        enabled: prev[id]?.enabled === false ? true : false,
        priority: prev[id]?.priority ?? 10,
      },
    }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return KNOWLEDGE_SOURCES.filter((s) => {
      if (region !== 'all' && s.region !== region) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q) ||
        s.specialty.toLowerCase().includes(q) ||
        s.sourceType.toLowerCase().includes(q)
      );
    });
  }, [region, search]);

  const counts = useMemo(() => {
    const verifiedLive = KNOWLEDGE_SOURCES.filter(
      (s) => s.liveConnectorId && liveMap[s.liveConnectorId]?.status === 'available'
    ).length;
    const needsKey = KNOWLEDGE_SOURCES.filter(
      (s) => s.connectionKind === 'api_key_required' || s.connectionKind === 'subscription'
    ).length;
    const openReady = KNOWLEDGE_SOURCES.filter(
      (s) => s.connectionKind === 'open_api' || s.connectionKind === 'api_key_optional'
    ).length;
    return { total: KNOWLEDGE_SOURCES.length, verifiedLive, needsKey, openReady };
  }, [liveMap]);

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title="مصادر المعرفة والشعر والتكاملات وAPI"
        description="سجل مركزي موحّد لمصادر الشعر والدواوين العربية والمكتبات والأرشيفات والمصادر العالمية. لا تظهر حالة «متصل» لأي مصدر إلا بعد نجاح فحص حي فعلي من الخادم."
        icon={<Globe className="w-5 h-5" />}
        actions={
          sectionTab === 'general' ? (
            <AdminButton
              variant="primary"
              size="sm"
              loading={testing}
              icon={testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void runLiveTest()}
            >
              اختبار الاتصال الحي
            </AdminButton>
          ) : undefined
        }
      />

      <AdminSegmentedControl<'poetry' | 'manual' | 'general'>
        size="sm"
        ariaLabel="أقسام مصادر المعرفة"
        value={sectionTab}
        onChange={setSectionTab}
        options={[
          { id: 'poetry', label: 'مصادر الشعر والدواوين الموحّدة' },
          { id: 'manual', label: 'المصادر اليدوية والروابط' },
          { id: 'general', label: 'المصادر المعرفية العامة وAPIs' },
        ]}
      />

      {sectionTab === 'poetry' ? (
        <PoetrySourcesManagerSection />
      ) : sectionTab === 'manual' ? (
        <ManualSourcesSection />
      ) : (
        <>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AdminStatCard
          label="إجمالي المصادر المسجّلة"
          value={counts.total}
          icon={<Globe className="w-4 h-4" />}
        />
        <AdminStatCard
          label="مفتوحة بدون مفتاح إلزامي"
          value={counts.openReady}
          tone="accent"
          icon={<ShieldCheck className="w-4 h-4" />}
        />
        <AdminStatCard
          label="تم تأكيد اتصالها الآن"
          value={checkedAt ? counts.verifiedLive : '—'}
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <AdminStatCard
          label="تتطلب مفتاح API أو اشتراكاً"
          value={counts.needsKey}
          tone="warning"
          icon={<KeyRound className="w-4 h-4" />}
        />
      </div>

      {testError && (
        <AdminNotice tone="warning" title="تعذّر إتمام الفحص الحي" description={testError} />
      )}

      {checkedAt && (
        <AdminNotice
          tone="success"
          title="تم تحديث نتائج الاختبار الحي"
          description={`آخر فحص من الخادم: ${new Date(checkedAt).toLocaleString('ar-IQ')}.`}
        />
      )}

      <AdminNotice
        tone="info"
        title="أمن المفاتيح والاعتمادات"
        description="تُحفظ مفاتيح API السرية على الخادم فقط ضمن متغيرات البيئة (Cloudflare / Server Secrets) ولا تُرسل أو تُعرض في واجهة المتصفح نهائياً."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <AdminSegmentedControl<SourceRegion>
          size="sm"
          ariaLabel="تصفية نطاق المصادر"
          value={region}
          onChange={setRegion}
          options={[
            { id: 'all', label: 'الكل', count: KNOWLEDGE_SOURCES.length },
            { id: 'arabic', label: 'العربية والعراقية', count: KNOWLEDGE_SOURCES.filter((s) => s.region === 'arabic').length },
            { id: 'global', label: 'العالمية', count: KNOWLEDGE_SOURCES.filter((s) => s.region === 'global').length },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو البلد أو التخصص..."
            className="admin-input w-full h-9 pr-9 pl-3 text-xs"
          />
        </div>
      </div>

      <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
        {filtered.map((src) => {
          const st = getStatusDisplay(src);
          const enabled = prefs[src.id]?.enabled !== false;
          return (
            <div
              key={src.id}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[var(--admin-glass-hover)] transition-colors"
            >
              <div className="min-w-0 space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-ink">{src.name}</span>
                  <AdminStatusLabel label={st.label} tone={st.tone} />
                  {typeof st.latency === 'number' && (
                    <span className="text-[11px] text-ink-muted tabular-nums">{st.latency}ms</span>
                  )}
                </div>
                <p className="text-[11.5px] text-ink-muted">
                  {[src.country, src.sourceType, src.connectionMethod].join(' · ')}
                </p>
                <p className="text-xs text-ink-secondary leading-relaxed">{src.specialty}</p>
                {st.note && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">{st.note}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={src.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--admin-glass-border)] text-[11px] font-semibold text-ink-secondary hover:text-accent whitespace-nowrap"
                >
                  <span>الموقع</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {src.docsUrl && (
                  <a
                    href={src.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--admin-glass-border)] text-[11px] font-semibold text-ink-secondary hover:text-accent whitespace-nowrap"
                  >
                    <span>توثيق API</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {src.connectionKind !== 'protected_no_api' && (
                  <button
                    type="button"
                    onClick={() => toggleSource(src.id)}
                    className={`h-8 px-3 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                      enabled
                        ? 'bg-accent/10 text-accent border-accent/25'
                        : 'bg-[var(--admin-subtle-bg)] text-ink-muted border-[var(--admin-glass-border)]'
                    }`}
                  >
                    {enabled ? 'مفعّل' : 'معطّل'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </AdminSurface>
        </>
      )}
    </div>
  );
}
