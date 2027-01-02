import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Copy,
  Edit3,
  Eye,
  Feather,
  FileEdit,
  FileText,
  Film,
  Flag,
  FolderKanban,
  Globe,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquare,
  Plus,
  PlusCircle,
  Quote,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { useAiStatus } from '../contexts/AiStatusContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured, STORAGE_BUCKETS } from '../lib/supabase';
import { peekCached, setCached } from '../lib/dataCache';
import {
  bootstrapFirstFounder,
  checkHasFounder,
  countArticlesInCategory,
  deleteAdminComment,
  deleteArticle,
  deleteAuthor,
  deleteCategory,
  deleteMediaAsset,
  ensureCoreCategories,
  fetchAdminArticles,
  fetchAdminAudioWorks,
  fetchAdminComments,
  fetchAdminPodcastEpisodes,
  fetchAdminPodcastShows,
  fetchAdminReports,
  fetchAdminSubmissions,
  fetchAdminUsers,
  fetchAdminVideos,
  fetchArchiveEmailSetting,
  fetchAuditLogs,
  fetchDashboardStats,
  fetchMediaLibrary,
  fetchNewsletterSubscribers,
  fetchSmartEditorArticleIds,
  fetchSubmissionEmailLogs,
  moderateComment,
  resolveReport,
  saveAuthor,
  saveCategory,
  updateArchiveEmailSetting,
  updateArticleStatus,
  updateSiteSettings,
  uploadMediaFile,
  type DashboardStats,
} from '../services/adminService';
import {
  fetchAuthors,
  fetchCategories,
  fetchSiteSettings,
  peekAuthors,
  peekCategories,
} from '../services/contentService';
import {
  auditActionLabel,
  canAccessAdmin,
  formatArabicDate,
  formatNumber,
  isAdminOrFounder,
  isEditorOrHigher,
  kindLabel,
  roleLabel,
  statusLabel,
} from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { EDITORIAL_CATEGORIES } from '../lib/editorialCategories';
import {
  inferPoetrySpecialty,
  isIraqiPopularPoem,
  normalizeClassicalPoetryForm,
  parsePoemMetaSubtitle,
  POETRY_SPECIALTIES,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
const ArticleEditor = React.lazy(() =>
  import('../components/admin/ArticleEditor').then((m) => ({ default: m.ArticleEditor }))
);
const PoemEditor = React.lazy(() =>
  import('../components/admin/PoemEditor').then((m) => ({ default: m.PoemEditor }))
);
const PoemBatchImporter = React.lazy(() =>
  import('../components/admin/PoemBatchImporter').then((m) => ({ default: m.PoemBatchImporter }))
);
const SubmissionsManager = React.lazy(() =>
  import('../components/admin/SubmissionsManager').then((m) => ({ default: m.SubmissionsManager }))
);
const EmailLogsTab = React.lazy(() =>
  import('../components/admin/EmailLogsTab').then((m) => ({ default: m.EmailLogsTab }))
);
const UsersManager = React.lazy(() =>
  import('../components/admin/UsersManager').then((m) => ({ default: m.UsersManager }))
);
const AuditLogsTab = React.lazy(() =>
  import('../components/admin/AuditLogsTab').then((m) => ({ default: m.AuditLogsTab }))
);
const VideosManager = React.lazy(() =>
  import('../components/admin/VideosManager').then((m) => ({ default: m.VideosManager }))
);
const PoetsManager = React.lazy(() =>
  import('../components/admin/PoetsManager').then((m) => ({ default: m.PoetsManager }))
);
const FiguresEncyclopediaManager = React.lazy(() =>
  import('../components/admin/FiguresEncyclopediaManager').then((m) => ({
    default: m.FiguresEncyclopediaManager,
  }))
);
const AutonomousDiscoveryCenter = React.lazy(() =>
  import('../components/admin/AutonomousDiscoveryCenter').then((m) => ({
    default: m.AutonomousDiscoveryCenter,
  }))
);
const HomepageMediaSettingsPanel = React.lazy(() =>
  import('../components/admin/HomepageMediaSettingsPanel').then((m) => ({
    default: m.HomepageMediaSettingsPanel,
  }))
);
import { DEFAULT_HOMEPAGE_MEDIA_SETTINGS } from '../lib/homepageMediaSettings';
import { ContentFilterBar } from '../components/admin/ContentFilterBar';
import {
  contentSourceLabel,
  createInitialFilterState,
  detectContentSource,
  filterAndSortArticles,
  getArticleWordCount,
  getImportBatchStatus,
  readCompletedImportBatches,
  readLocalSmartEditorIds,
  rememberSmartEditorArticleId,
  writeCompletedImportBatches,
  IMPORT_BATCH_DEFINITIONS,
  type ContentFilterState,
  type ImportBatchId,
} from '../lib/adminContent';
import { EmptyState } from '../components/ui/EmptyState';
import {
  AdminAvatar,
  AdminButton,
  AdminIconButton,
  AdminModal,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
  articleStatusTone,
} from '../components/admin/ui/AdminUI';
import { PoemListItem } from '../components/admin/PoemListItem';
const BatchEnrichmentPanel = React.lazy(() =>
  import('../components/admin/BatchEnrichmentPanel').then((m) => ({
    default: m.BatchEnrichmentPanel,
  }))
);
const FactCheckAuditCenter = React.lazy(() =>
  import('../components/admin/FactCheckAuditCenter').then((m) => ({
    default: m.FactCheckAuditCenter,
  }))
);
const DraftsResetManager = React.lazy(() =>
  import('../components/admin/DraftsResetManager').then((m) => ({
    default: m.DraftsResetManager,
  }))
);
import { BulkActionBar } from '../components/admin/BulkActionBar';
const BulkDeleteConfirmModal = React.lazy(() =>
  import('../components/admin/BulkDeleteConfirmModal').then((m) => ({
    default: m.BulkDeleteConfirmModal,
  }))
);
const BulkPublishModal = React.lazy(() =>
  import('../components/admin/BulkPublishModal').then((m) => ({
    default: m.BulkPublishModal,
  }))
);
import { evaluateArticleEligibility } from '../lib/publishEligibility';
import { fetchStaffPoets } from '../services/poetsService';
import type { PoetRecord } from '../lib/poetsConfig';

const SmartEditorPanel = React.lazy(() =>
  import('../components/admin/SmartEditorPanel').then((m) => ({ default: m.SmartEditorPanel }))
);
const AiSettingsPanel = React.lazy(() =>
  import('../components/admin/AiSettingsPanel').then((m) => ({ default: m.AiSettingsPanel }))
);
const SiteControlPanel = React.lazy(() =>
  import('../components/admin/SiteControlPanel').then((m) => ({ default: m.SiteControlPanel }))
);
const GlobalImageEnginePanel = React.lazy(() =>
  import('../components/admin/GlobalImageEnginePanel').then((m) => ({
    default: m.GlobalImageEnginePanel,
  }))
);
const EditorialStudioPanel = React.lazy(() =>
  import('../components/admin/EditorialStudioPanel').then((m) => ({
    default: m.EditorialStudioPanel,
  }))
);
const KnowledgeSourcesPanel = React.lazy(() =>
  import('../components/admin/KnowledgeSourcesPanel').then((m) => ({
    default: m.KnowledgeSourcesPanel,
  }))
);
const RecycleBinPanel = React.lazy(() =>
  import('../components/admin/RecycleBinPanel').then((m) => ({
    default: m.RecycleBinPanel,
  }))
);
const FounderOverviewPanel = React.lazy(() =>
  import('../components/admin/FounderOverviewPanel').then((m) => ({
    default: m.FounderOverviewPanel,
  }))
);
const QuotesManager = React.lazy(() =>
  import('../components/admin/QuotesManager').then((m) => ({
    default: m.QuotesManager,
  }))
);
const CorrectionsManager = React.lazy(() =>
  import('../components/admin/CorrectionsManager').then((m) => ({
    default: m.CorrectionsManager,
  }))
);
const MediaPostsManager = React.lazy(() =>
  import('../components/admin/MediaPostsManager').then((m) => ({
    default: m.MediaPostsManager,
  }))
);
const VerificationManager = React.lazy(() =>
  import('../components/admin/VerificationManager').then((m) => ({
    default: m.VerificationManager,
  }))
);
import type { AudioWork } from '../lib/audioWorksConfig';
import type {
  AppRole,
  Article,
  ArticleStatus,
  AuditLog,
  Author,
  Category,
  CommentItem,
  MediaAsset,
  NewsletterSubscriber,
  PodcastEpisode,
  PodcastShow,
  Profile,
  ReportItem,
  SiteSettingsMap,
  Submission,
  SubmissionEmailLog,
  VideoItem,
} from '../types/database';

type AdminTab =
  | 'overview'
  | 'articles'
  | 'poems'
  | 'reviews'
  | 'drafts'
  | 'archive'
  | 'recycle-bin'
  | 'batch-import'
  | 'knowledge-sources'
  | 'videos'
  | 'video-new'
  | 'videos-published'
  | 'videos-drafts'
  | 'categories'
  | 'poets'
  | 'figures'
  | 'discovery-center'
  | 'authors'
  | 'editorial-board'
  | 'users'
  | 'submissions'
  | 'emails'
  | 'comments'
  | 'media'
  | 'audit-logs'
  | 'settings'
  | 'smart-editor'
  | 'ai-settings'
  | 'site-control'
  | 'global-media'
  | 'editorial-studio'
  | 'quotes'
  | 'corrections'
  | 'media-posts'
  | 'verification';

const VALID_ADMIN_TABS: readonly AdminTab[] = [
  'overview',
  'articles',
  'poems',
  'quotes',
  'reviews',
  'corrections',
  'drafts',
  'archive',
  'recycle-bin',
  'batch-import',
  'knowledge-sources',
  'media-posts',
  'videos',
  'video-new',
  'videos-published',
  'videos-drafts',
  'categories',
  'poets',
  'figures',
  'discovery-center',
  'authors',
  'editorial-board',
  'users',
  'verification',
  'submissions',
  'emails',
  'comments',
  'media',
  'audit-logs',
  'settings',
  'smart-editor',
  'ai-settings',
  'site-control',
  'global-media',
  'editorial-studio',
];

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const getEditorialOrder = (author: Author): number => {
  const n = Number(author.social_links?.editorial_order);
  return Number.isFinite(n) ? n : 9999;
};

const entityTypeLabel = (entityType: string): string => {
  switch (entityType) {
    case 'article':
    case 'articles':
      return 'مقال / قصيدة';
    case 'author':
    case 'authors':
      return 'كاتب';
    case 'category':
    case 'categories':
      return 'قسم';
    case 'submission':
    case 'submissions':
      return 'طلب انضمام';
    case 'user_role':
    case 'user_roles':
    case 'profile':
    case 'profiles':
      return 'مستخدم / دور';
    case 'comment':
    case 'comments':
      return 'تعليق';
    case 'report':
    case 'reports':
      return 'بلاغ';
    case 'media':
    case 'media_asset':
    case 'media_assets':
      return 'وسائط';
    case 'site_settings':
    case 'setting':
    case 'settings':
      return 'إعدادات';
    default:
      return entityType;
  }
};

interface AdminDashboardSnapshot {
  stats: DashboardStats | null;
  articles: Article[];
  categories: Category[];
  authors: Author[];
  submissions: Submission[];
  emailLogs: SubmissionEmailLog[];
  emailMigrationMissing: boolean;
  sendEmailOnArchive: boolean;
  users: Profile[];
  comments: CommentItem[];
  reports: ReportItem[];
  media: MediaAsset[];
  podcastShows: PodcastShow[];
  podcastEpisodes: PodcastEpisode[];
  audioWorks: AudioWork[];
  adminVideos: VideoItem[];
  subscribers: NewsletterSubscriber[];
  logs: AuditLog[];
  settings: SiteSettingsMap | null;
  smartEditorArticleIds?: string[];
}

const ADMIN_CACHE_TTL_MS = 60_000;
const adminSnapshotKey = (userId: string, role: AppRole | null) =>
  `priv:admin:${userId}:${role ?? 'none'}:snapshot`;

function AdminListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden"
      aria-busy="true"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p-4 flex items-center justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="h-3 w-32 rounded-md bg-surface-subtle animate-pulse" />
            <div className="h-4 w-3/4 rounded-md bg-surface-subtle animate-pulse" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-7 w-16 rounded-full bg-surface-subtle animate-pulse" />
            <div className="h-7 w-7 rounded-full bg-surface-subtle animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminDashboard() {
  const { user, role, loading: authLoading, roleLoading, roleError, refreshProfile } = useAuth();
  const { refreshSettings } = useSiteSettings();
  const { showButton } = useSiteControl();
  const { askAlmasahaEnabled } = useAiStatus();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const requestedSubmissionId = searchParams.get('submission');
  const requestedArticleId = searchParams.get('article');
  const initialTab: AdminTab =
    requestedTab && (VALID_ADMIN_TABS as readonly string[]).includes(requestedTab)
      ? (requestedTab as AdminTab)
      : 'overview';

  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(
    requestedSubmissionId
  );
  const [pendingDeepLinkArticleId, setPendingDeepLinkArticleId] = useState<string | null>(
    requestedArticleId
  );
  const [selectedUserIdForTab, setSelectedUserIdForTab] = useState<string | null>(null);

  useEffect(() => {
    if (requestedTab && (VALID_ADMIN_TABS as readonly string[]).includes(requestedTab)) {
      setTab(requestedTab as AdminTab);
    }
    if (requestedSubmissionId) {
      setSelectedSubmissionId(requestedSubmissionId);
    }
    if (requestedArticleId) {
      setPendingDeepLinkArticleId(requestedArticleId);
    }
  }, [requestedTab, requestedSubmissionId, requestedArticleId]);
  const [hasFounder, setHasFounder] = useState<boolean>(true);
  const [claimingFounder, setClaimingFounder] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    const html = document.documentElement;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  const initialSnapshot =
    user?.id && canAccessAdmin(role)
      ? peekCached<AdminDashboardSnapshot>(adminSnapshotKey(user.id, role))
      : undefined;

  const publicSeedCategories = peekCategories(true) ?? peekCategories(false);
  const publicSeedAuthors = peekAuthors();

  const [loading, setLoading] = useState<boolean>(
    () => Boolean(isSupabaseConfigured && user?.id && canAccessAdmin(role) && !initialSnapshot)
  );
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(initialSnapshot));
  const [loadedSections, setLoadedSections] = useState<Partial<Record<string, boolean>>>(() => ({
    categories: Boolean(initialSnapshot?.categories?.length || publicSeedCategories?.length),
    authors: Boolean(initialSnapshot?.authors?.length || publicSeedAuthors?.length),
  }));
  const isSectionLoaded = (key: string) => hasLoaded || Boolean(loadedSections[key]);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<string, string>>>({});
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(() => initialSnapshot?.stats ?? null);
  const [articles, setArticles] = useState<Article[]>(() => initialSnapshot?.articles ?? []);
  const [articleFilters, setArticleFilters] = useState<ContentFilterState>(() =>
    createInitialFilterState()
  );
  const [poemFilters, setPoemFilters] = useState<ContentFilterState>(() =>
    createInitialFilterState({ kind: 'poem' })
  );
  const [draftFilters, setDraftFilters] = useState<ContentFilterState>(() =>
    createInitialFilterState({ status: 'draft' })
  );
  const [reviewFilters, setReviewFilters] = useState<ContentFilterState>(() =>
    createInitialFilterState({ status: 'in_review' })
  );
  const [archiveFilters, setArchiveFilters] = useState<ContentFilterState>(() =>
    createInitialFilterState({ status: 'archived' })
  );
  const [reviewKindTab, setReviewKindTab] = useState<'articles' | 'poems' | 'enrich' | 'audit'>('articles');
  const [encyclopediaPoets, setEncyclopediaPoets] = useState<PoetRecord[]>([]);
  const [selectedContentIds, setSelectedContentIds] = useState<Set<string>>(new Set());
  const [bulkPublishOpen, setBulkPublishOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState<Set<string>>(new Set());
  const [bulkMediaDeleteOpen, setBulkMediaDeleteOpen] = useState(false);
  const [draftsResetOpen, setDraftsResetOpen] = useState(false);

  const [visibleLimits, setVisibleLimits] = useState({
    articles: 40,
    poems: 40,
    drafts: 40,
    reviews: 40,
    archive: 40,
  });
  const showMoreRows = React.useCallback((key: keyof typeof visibleLimits) => {
    setVisibleLimits((prev) => ({ ...prev, [key]: prev[key] + 40 }));
  }, []);

  const toggleSelectedContent = React.useCallback((id: string) => {
    setSelectedContentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const [draftKindTab, setDraftKindTab] = useState<'articles' | 'poems'>('articles');
  const [draftSourceTab, setDraftSourceTab] = useState<
    'all' | 'smart_editor' | 'manual' | 'imported'
  >('all');
  const [archiveKindTab, setArchiveKindTab] = useState<'all' | 'articles' | 'poems'>('all');
  const [completedBatches, setCompletedBatches] = useState<Set<ImportBatchId>>(() =>
    readCompletedImportBatches()
  );
  const [smartEditorArticleIds, setSmartEditorArticleIds] = useState<Set<string>>(() => {
    const merged = readLocalSmartEditorIds();
    for (const id of initialSnapshot?.smartEditorArticleIds ?? []) {
      merged.add(id);
    }
    return merged;
  });
  const [importingDraftBatch, setImportingDraftBatch] = useState<ImportBatchId | null>(null);
  const [editingArticle, setEditingArticle] = useState<Article | null | 'new'>(null);
  const [editingPoem, setEditingPoem] = useState<Article | null | 'new'>(null);
  const [poemsSubTab, setPoemsSubTab] = useState<'list' | 'import'>('list');

  const deepLinkRefreshAttemptedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingDeepLinkArticleId) {
      deepLinkRefreshAttemptedRef.current = null;
      return;
    }
    const match = articles.find((a) => a.id === pendingDeepLinkArticleId);
    if (match) {
      setEditingArticle(match);
      setPendingDeepLinkArticleId(null);
      deepLinkRefreshAttemptedRef.current = null;
      return;
    }
    if (deepLinkRefreshAttemptedRef.current === pendingDeepLinkArticleId) return;
    deepLinkRefreshAttemptedRef.current = pendingDeepLinkArticleId;
    let active = true;
    fetchAdminArticles()
      .then((fresh) => {
        if (!active) return;
        setArticles(fresh);
        const found = fresh.find((a) => a.id === pendingDeepLinkArticleId);
        if (found) {
          setEditingArticle(found);
          setPendingDeepLinkArticleId(null);
        }
      })
      .catch(() => {
        // Keep regular drafts tab visible even if refresh fails transiently
      });
    return () => {
      active = false;
    };
  }, [pendingDeepLinkArticleId, articles]);

  const [categories, setCategories] = useState<Category[]>(
    () => initialSnapshot?.categories ?? publicSeedCategories ?? []
  );
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catOrder, setCatOrder] = useState('0');
  const [catActive, setCatActive] = useState(true);

  const [authors, setAuthors] = useState<Author[]>(
    () => initialSnapshot?.authors ?? publicSeedAuthors ?? []
  );
  const [editingAuthor, setEditingAuthor] = useState<Partial<Author> | null>(null);
  const [authorMode, setAuthorMode] = useState<'author' | 'board'>('author');
  const [selectedBoardCandidateId, setSelectedBoardCandidateId] = useState('');
  const [authorAvatarUploading, setAuthorAvatarUploading] = useState(false);
  const authorFileInputRef = useRef<HTMLInputElement>(null);

  const [submissions, setSubmissions] = useState<Submission[]>(() => initialSnapshot?.submissions ?? []);
  const [emailLogs, setEmailLogs] = useState<SubmissionEmailLog[]>(() => initialSnapshot?.emailLogs ?? []);
  const [emailMigrationMissing, setEmailMigrationMissing] = useState<boolean>(
    () => initialSnapshot?.emailMigrationMissing ?? false
  );
  const [sendEmailOnArchive, setSendEmailOnArchive] = useState<boolean>(
    () => initialSnapshot?.sendEmailOnArchive ?? false
  );
  const [users, setUsers] = useState<Profile[]>(() => initialSnapshot?.users ?? []);
  const [comments, setComments] = useState<CommentItem[]>(() => initialSnapshot?.comments ?? []);
  const [reports, setReports] = useState<ReportItem[]>(() => initialSnapshot?.reports ?? []);
  const [media, setMedia] = useState<MediaAsset[]>(() => initialSnapshot?.media ?? []);
  const [podcastShows, setPodcastShows] = useState<PodcastShow[]>(() => initialSnapshot?.podcastShows ?? []);
  const [podcastEpisodes, setPodcastEpisodes] = useState<PodcastEpisode[]>(
    () => initialSnapshot?.podcastEpisodes ?? []
  );
  const [audioWorks, setAudioWorks] = useState<AudioWork[]>(() => initialSnapshot?.audioWorks ?? []);
  const [adminVideos, setAdminVideos] = useState<VideoItem[]>(() => initialSnapshot?.adminVideos ?? []);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>(
    () => initialSnapshot?.subscribers ?? []
  );
  const [logs, setLogs] = useState<AuditLog[]>(() => initialSnapshot?.logs ?? []);
  const [settings, setSettings] = useState<SiteSettingsMap | null>(() => initialSnapshot?.settings ?? null);
  const [settingsTab, setSettingsTab] = useState<
    'general' | 'homepage' | 'contact' | 'about' | 'policies' | 'social' | 'seo' | 'newsletter'
  >('general');

  const [uploadBucket, setUploadBucket] = useState<string>(STORAGE_BUCKETS.articleImages);
  const [busy, setBusy] = useState(false);
  const [busyArticleId, setBusyArticleId] = useState<string | null>(null);
  const busyArticleRef = useRef<Set<string>>(new Set());
  const loadSeqRef = useRef(0);
  const inFlightLoadRef = useRef(false);
  const articlesRefreshSeqRef = useRef(0);
  const articlesRef = useRef<Article[]>(articles);
  useEffect(() => {
    articlesRef.current = articles;
  }, [articles]);

  useEffect(() => {
    applyPageSeo({
      title: 'لوحة التحرير والإدارة | المساحة',
      path: '/admin',
      noindex: true,
    });
    if (isSupabaseConfigured && user?.id && role !== 'founder') {
      let active = true;
      checkHasFounder()
        .then((exists) => {
          if (active) setHasFounder(exists);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [user?.id, role]);

  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id || !canAccessAdmin(role)) return;
    let active = true;
    fetchStaffPoets()
      .then((res) => {
        if (active && !res.migrationRequired && Array.isArray(res.poets)) {
          setEncyclopediaPoets(res.poets);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, role]);

  const markBatchComplete = (batchId: ImportBatchId) => {
    setCompletedBatches((prev) => {
      if (prev.has(batchId)) return prev;
      const next = new Set(prev);
      next.add(batchId);
      writeCompletedImportBatches(next);
      return next;
    });
  };

  useEffect(() => {
    if (!isSectionLoaded('articles') || articles.length === 0) return;
    setCompletedBatches((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const def of IMPORT_BATCH_DEFINITIONS) {
        if (next.has(def.id)) continue;
        const status = getImportBatchStatus(def.id, articles, next);
        if (status.importedCount >= def.expectedCount) {
          next.add(def.id);
          changed = true;
        }
      }
      if (!changed) return prev;
      writeCompletedImportBatches(next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articles, hasLoaded, loadedSections.articles]);

  /**
   * تحميل أقسام لوحة الإدارة بشكل متوازٍ وتدريجي: كل استعلام يحدّث قسمه فور وصوله
   * دون انتظار بقية الجداول، مع الحفاظ على البيانات المعروضة أثناء التحديث اليدوي.
   */
  const loadData = async (forceRefresh = false) => {
    if (!isSupabaseConfigured || !user || !canAccessAdmin(role)) return;
    const shouldForce = forceRefresh === true;
    if (!shouldForce && inFlightLoadRef.current) return;
    inFlightLoadRef.current = true;
    const seq = ++loadSeqRef.current;
    const cacheKey = adminSnapshotKey(user.id, role);
    const cached = peekCached<AdminDashboardSnapshot>(cacheKey);
    if ((!cached && !hasLoaded) || shouldForce) {
      setLoading(true);
    }

    const errors: Partial<Record<string, string>> = {};
    const extractMsg = (reason: unknown, fallback: string) =>
      formatSupabaseError(reason, fallback);

    const canStaff = isEditorOrHigher(role);
    const canAdmin = isAdminOrFounder(role);

    const markLoaded = (key: string) => {
      setLoadedSections((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    };

    const nextSnapshot: AdminDashboardSnapshot = {
      stats: cached?.stats ?? stats,
      articles: cached?.articles ?? articles,
      categories: cached?.categories ?? categories,
      authors: cached?.authors ?? authors,
      submissions: cached?.submissions ?? submissions,
      emailLogs: cached?.emailLogs ?? emailLogs,
      emailMigrationMissing: cached?.emailMigrationMissing ?? emailMigrationMissing,
      sendEmailOnArchive: cached?.sendEmailOnArchive ?? sendEmailOnArchive,
      users: cached?.users ?? users,
      comments: cached?.comments ?? comments,
      reports: cached?.reports ?? reports,
      media: cached?.media ?? media,
      podcastShows: cached?.podcastShows ?? podcastShows,
      podcastEpisodes: cached?.podcastEpisodes ?? podcastEpisodes,
      audioWorks: cached?.audioWorks ?? audioWorks,
      adminVideos: cached?.adminVideos ?? adminVideos,
      subscribers: cached?.subscribers ?? subscribers,
      logs: cached?.logs ?? logs,
      settings: cached?.settings ?? settings,
      smartEditorArticleIds: cached?.smartEditorArticleIds ?? Array.from(smartEditorArticleIds),
    };

    const runTask = <T,>(
      sectionKey: string,
      promise: Promise<T>,
      onSuccess: (value: T) => void,
      errorFallback: string,
      errorKey = sectionKey
    ) =>
      promise
        .then((value) => {
          if (seq !== loadSeqRef.current) return;
          onSuccess(value);
          markLoaded(sectionKey);
        })
        .catch((err) => {
          if (seq !== loadSeqRef.current) return;
          errors[errorKey] = extractMsg(err, errorFallback);
          markLoaded(sectionKey);
        });

    const tasks: Promise<unknown>[] = [
      runTask(
        'categories',
        fetchCategories(true, { forceRefresh: shouldForce }),
        (val) => {
          setCategories(val);
          nextSnapshot.categories = val;
        },
        'تعذّر تحميل الأقسام.'
      ),
      runTask(
        'authors',
        fetchAuthors({ forceRefresh: shouldForce }),
        (val) => {
          setAuthors(val);
          nextSnapshot.authors = val;
        },
        'تعذّر تحميل الكتّاب.'
      ),
      runTask(
        'articles',
        fetchAdminArticles(),
        (val) => {
          setArticles(val);
          nextSnapshot.articles = val;
        },
        'تعذّر تحميل المقالات.'
      ),
    ];

    if (canStaff) {
      tasks.push(
        runTask(
          'podcastShows',
          fetchAdminPodcastShows(),
          (val) => {
            setPodcastShows(val);
            nextSnapshot.podcastShows = val;
          },
          'تعذّر تحميل برامج البودكاست.',
          'podcasts'
        ),
        runTask(
          'podcasts',
          fetchAdminPodcastEpisodes(),
          (val) => {
            setPodcastEpisodes(val);
            nextSnapshot.podcastEpisodes = val;
          },
          'تعذّر تحميل حلقات البودكاست.'
        ),
        runTask(
          'videos',
          fetchAdminVideos(),
          (val) => {
            setAdminVideos(val);
            nextSnapshot.adminVideos = val;
          },
          'تعذّر تحميل المرئيات.'
        ),
        runTask(
          'audio-works',
          fetchAdminAudioWorks(),
          (val) => {
            setAudioWorks(val);
            nextSnapshot.audioWorks = val;
          },
          'تعذّر تحميل الأغاني والشعر الصوتي.'
        )
      );
    }

    if (canAdmin) {
      tasks.push(
        runTask(
          'stats',
          fetchDashboardStats(),
          (val) => {
            if (val) {
              setStats(val);
              nextSnapshot.stats = val;
            }
          },
          'تعذّر تحميل الإحصائيات.',
          'overview'
        ),
        runTask(
          'submissions',
          fetchAdminSubmissions(),
          (val) => {
            setSubmissions(val);
            nextSnapshot.submissions = val;
          },
          'تعذّر تحميل طلبات الانضمام.'
        ),
        runTask(
          'users',
          fetchAdminUsers(),
          (val) => {
            setUsers(val);
            nextSnapshot.users = val;
          },
          'تعذّر تحميل المستخدمين.'
        ),
        runTask(
          'comments',
          fetchAdminComments(),
          (val) => {
            setComments(val);
            nextSnapshot.comments = val;
          },
          'تعذّر تحميل التعليقات.'
        ),
        runTask(
          'reports',
          fetchAdminReports(),
          (val) => {
            setReports(val);
            nextSnapshot.reports = val;
          },
          'تعذّر تحميل البلاغات.'
        ),
        runTask(
          'media',
          fetchMediaLibrary(),
          (val) => {
            setMedia(val);
            nextSnapshot.media = val;
          },
          'تعذّر تحميل مكتبة الوسائط.'
        ),
        runTask(
          'newsletter',
          fetchNewsletterSubscribers(),
          (val) => {
            setSubscribers(val);
            nextSnapshot.subscribers = val;
          },
          'تعذّر تحميل مشتركي النشرة.'
        ),
        runTask(
          'audit-logs',
          fetchAuditLogs(),
          (val) => {
            setLogs(val);
            nextSnapshot.logs = val;
          },
          'تعذّر تحميل سجل التدقيق.'
        ),
        fetchSmartEditorArticleIds()
          .then((ids) => {
            const merged = readLocalSmartEditorIds();
            ids.forEach((id) => merged.add(id));
            setSmartEditorArticleIds(merged);
            nextSnapshot.smartEditorArticleIds = Array.from(merged);
          })
          .catch(() => {}),
        runTask(
          'settings',
          fetchSiteSettings({ forceRefresh: shouldForce }),
          (val) => {
            if (val) {
              setSettings(val);
              nextSnapshot.settings = val;
            }
          },
          'تعذّر تحميل إعدادات المجلة.'
        ),
        fetchSubmissionEmailLogs()
          .then((val) => {
            setEmailLogs(val.logs);
            setEmailMigrationMissing(val.migrationMissing);
            nextSnapshot.emailLogs = val.logs;
            nextSnapshot.emailMigrationMissing = val.migrationMissing;
            markLoaded('emails');
          })
          .catch(() => markLoaded('emails')),
        fetchArchiveEmailSetting()
          .then((val) => {
            setSendEmailOnArchive(val);
            nextSnapshot.sendEmailOnArchive = val;
          })
          .catch(() => {})
      );
    }

    let loadTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled(tasks),
        new Promise<void>((resolve) => {
          loadTimer = setTimeout(resolve, 20_000);
        }),
      ]);
    } finally {
      if (loadTimer !== undefined) clearTimeout(loadTimer);
      if (seq === loadSeqRef.current) {
        inFlightLoadRef.current = false;
      }
    }
    if (seq !== loadSeqRef.current) return;

    setCached(cacheKey, nextSnapshot, { maxAgeMs: ADMIN_CACHE_TTL_MS });
    setSectionErrors(errors);
    setHasLoaded(true);
    setLoading(false);
  };

  const hydrateArticleLocally = (raw: Article): Article => ({
    ...raw,
    author:
      raw.author ?? (raw.author_id ? authors.find((a) => a.id === raw.author_id) ?? null : null),
    category:
      raw.category ??
      (raw.category_id ? categories.find((c) => c.id === raw.category_id) ?? null : null),
  });

  const syncArticlesSnapshot = (nextArticles: Article[], nextStats?: DashboardStats | null) => {
    if (!user?.id || !canAccessAdmin(role)) return;
    const cacheKey = adminSnapshotKey(user.id, role);
    const prevCached = peekCached<AdminDashboardSnapshot>(cacheKey);
    if (!prevCached) return;
    setCached(
      cacheKey,
      {
        ...prevCached,
        articles: nextArticles,
        ...(nextStats !== undefined ? { stats: nextStats } : {}),
      },
      { maxAgeMs: ADMIN_CACHE_TTL_MS }
    );
  };

  const upsertArticleInState = (rawSaved: Article) => {
    const saved = hydrateArticleLocally(rawSaved);
    const prev = articlesRef.current;
    const exists = prev.some((a) => a.id === saved.id);
    const merged = exists
      ? prev.map((a) => (a.id === saved.id ? saved : a))
      : [saved, ...prev];
    const sorted = [...merged].sort((a, b) => {
      const am = new Date(a.updated_at || a.created_at).getTime() || 0;
      const bm = new Date(b.updated_at || b.created_at).getTime() || 0;
      return bm - am;
    });
    articlesRef.current = sorted;
    setArticles(sorted);

    const publishedCount = sorted.filter((a) => a.status === 'published').length;
    const draftCount = sorted.filter((a) => a.status === 'draft').length;
    const inReviewCount = sorted.filter((a) => a.status === 'in_review').length;
    const updatedStats = stats
      ? {
          ...stats,
          articlesCount: sorted.length,
          publishedCount,
          draftCount,
          inReviewCount,
        }
      : null;
    if (updatedStats) setStats(updatedStats);
    syncArticlesSnapshot(sorted, updatedStats ?? undefined);
    setLoadedSections((prevLoaded) => (prevLoaded.articles ? prevLoaded : { ...prevLoaded, articles: true }));
  };

  const refreshArticlesAndStats = async () => {
    if (!isSupabaseConfigured || !user || !canAccessAdmin(role)) return;
    const reqSeq = ++articlesRefreshSeqRef.current;
    try {
      const [freshArticles, freshStats] = await Promise.allSettled([
        fetchAdminArticles(),
        isAdminOrFounder(role) ? fetchDashboardStats() : Promise.resolve(null),
      ]);
      if (reqSeq !== articlesRefreshSeqRef.current) return;
      if (freshArticles.status === 'fulfilled') {
        const list = freshArticles.value;
        setArticles(list);
        setLoadedSections((prev) => (prev.articles ? prev : { ...prev, articles: true }));
        setSectionErrors((prev) => {
          if (!prev.articles) return prev;
          const next = { ...prev };
          delete next.articles;
          return next;
        });
        const nextStats =
          freshStats.status === 'fulfilled' && freshStats.value ? freshStats.value : undefined;
        if (nextStats) setStats(nextStats);
        syncArticlesSnapshot(list, nextStats);
      }
    } catch {
      // Keep the already-confirmed optimistic DB row in state
    }
  };

  const handleQuickStatusChange = async (
    art: Article,
    nextStatus: ArticleStatus,
    successMsg: string,
    errorFallback: string,
    toastType: 'success' | 'info' = 'success'
  ) => {
    if (!user?.id || busyArticleRef.current.has(art.id)) return;
    if (!isAdminOrFounder(role) && art.created_by !== user.id) {
      toast('يمكنك تعديل حالة منشوراتك الخاصة فقط.', 'error');
      return;
    }
    busyArticleRef.current.add(art.id);
    setBusyArticleId(art.id);
    try {
      const updated = await updateArticleStatus(art, nextStatus, user.id);
      upsertArticleInState(updated);
      toast(successMsg, toastType);
      void refreshArticlesAndStats();
    } catch (err) {
      toast(formatSupabaseError(err, errorFallback), 'error');
    } finally {
      busyArticleRef.current.delete(art.id);
      setBusyArticleId((prev) => (prev === art.id ? null : prev));
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id || !canAccessAdmin(role)) return;
    const cached = peekCached<AdminDashboardSnapshot>(adminSnapshotKey(user.id, role));
    if (cached) {
      setStats(cached.stats);
      setArticles(cached.articles);
      setCategories(cached.categories);
      setAuthors(cached.authors);
      setSubmissions(cached.submissions);
      setEmailLogs(cached.emailLogs);
      setEmailMigrationMissing(cached.emailMigrationMissing);
      setSendEmailOnArchive(cached.sendEmailOnArchive);
      setUsers(cached.users);
      setComments(cached.comments);
      setReports(cached.reports);
      setMedia(cached.media);
      setPodcastShows(cached.podcastShows);
      setPodcastEpisodes(cached.podcastEpisodes);
      setAudioWorks(cached.audioWorks);
      setAdminVideos(cached.adminVideos);
      setSubscribers(cached.subscribers);
      setLogs(cached.logs);
      setSettings(cached.settings);
      if (cached.smartEditorArticleIds?.length) {
        const merged = readLocalSmartEditorIds();
        cached.smartEditorArticleIds.forEach((id) => merged.add(id));
        setSmartEditorArticleIds(merged);
      }
      setHasLoaded(true);
      setLoading(false);
    }
    loadData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, role]);

  const onlyArticles = React.useMemo(() => articles.filter((a) => a.kind !== 'poem'), [articles]);
  const onlyPoems = React.useMemo(() => articles.filter((a) => a.kind === 'poem'), [articles]);
  const articlesInReview = React.useMemo(
    () => onlyArticles.filter((a) => a.status === 'in_review'),
    [onlyArticles]
  );
  const poemsInReview = React.useMemo(
    () => onlyPoems.filter((a) => a.status === 'in_review'),
    [onlyPoems]
  );
  const articleDrafts = React.useMemo(
    () => onlyArticles.filter((a) => a.status === 'draft'),
    [onlyArticles]
  );
  const poemDrafts = React.useMemo(
    () => onlyPoems.filter((a) => a.status === 'draft'),
    [onlyPoems]
  );
  const archivedArticles = React.useMemo(
    () => onlyArticles.filter((a) => a.status === 'archived'),
    [onlyArticles]
  );
  const archivedPoems = React.useMemo(
    () => onlyPoems.filter((a) => a.status === 'archived'),
    [onlyPoems]
  );
  const allArchived = React.useMemo(
    () => articles.filter((a) => a.status === 'archived'),
    [articles]
  );

  const userNameById = React.useMemo(
    () => new Map(users.map((u) => [u.id, u.full_name || u.username || u.id.slice(0, 8)])),
    [users]
  );

  const filteredArticles = React.useMemo(
    () =>
      filterAndSortArticles({
        items: onlyArticles,
        filters: articleFilters,
        smartEditorIds: smartEditorArticleIds,
      }),
    [onlyArticles, articleFilters, smartEditorArticleIds]
  );

  const filteredPoems = React.useMemo(
    () =>
      filterAndSortArticles({
        items: onlyPoems,
        filters: poemFilters,
        smartEditorIds: smartEditorArticleIds,
      }),
    [onlyPoems, poemFilters, smartEditorArticleIds]
  );

  const draftBaseItems = draftKindTab === 'articles' ? articleDrafts : poemDrafts;
  const draftSourceCounts = React.useMemo(() => {
    let smart_editor = 0;
    let manual = 0;
    let imported = 0;
    for (const item of draftBaseItems) {
      const src = detectContentSource(item, smartEditorArticleIds);
      if (src === 'smart_editor') smart_editor++;
      else if (src === 'manual') manual++;
      else if (src === 'imported') imported++;
    }
    return { all: draftBaseItems.length, smart_editor, manual, imported };
  }, [draftBaseItems, smartEditorArticleIds]);

  const draftSourceFilteredItems = React.useMemo(
    () =>
      draftSourceTab === 'all'
        ? draftBaseItems
        : draftBaseItems.filter(
            (item) => detectContentSource(item, smartEditorArticleIds) === draftSourceTab
          ),
    [draftBaseItems, draftSourceTab, smartEditorArticleIds]
  );

  const filteredDrafts = React.useMemo(
    () =>
      filterAndSortArticles({
        items: draftSourceFilteredItems,
        filters: draftFilters,
        smartEditorIds: smartEditorArticleIds,
        ignoreStatus: true,
        ignoreSource: true,
      }),
    [draftSourceFilteredItems, draftFilters, smartEditorArticleIds]
  );

  const reviewBaseItems = reviewKindTab === 'poems' ? poemsInReview : articlesInReview;
  const filteredReviews = React.useMemo(
    () =>
      filterAndSortArticles({
        items: reviewBaseItems,
        filters: reviewFilters,
        smartEditorIds: smartEditorArticleIds,
        ignoreStatus: true,
      }),
    [reviewBaseItems, reviewFilters, smartEditorArticleIds]
  );

  const archiveBaseItems =
    archiveKindTab === 'articles'
      ? archivedArticles
      : archiveKindTab === 'poems'
      ? archivedPoems
      : allArchived;
  const filteredArchive = React.useMemo(
    () =>
      filterAndSortArticles({
        items: archiveBaseItems,
        filters: archiveFilters,
        smartEditorIds: smartEditorArticleIds,
        ignoreStatus: true,
      }),
    [archiveBaseItems, archiveFilters, smartEditorArticleIds]
  );

  const editorialBoard = React.useMemo(
    () =>
      authors
        .filter((a) => a.is_editorial_board)
        .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b)),
    [authors]
  );

  const poetLookup = React.useMemo(() => {
    const byId = new Map<string, PoetRecord>();
    const byName = new Map<string, PoetRecord>();
    for (const p of encyclopediaPoets) {
      byId.set(p.id, p);
      if (p.full_name) byName.set(p.full_name.trim().toLowerCase(), p);
      if (p.literary_name) byName.set(p.literary_name.trim().toLowerCase(), p);
    }
    return { byId, byName };
  }, [encyclopediaPoets]);

  const openEditorFor = React.useCallback((art: Article) => {
    if (!isAdminOrFounder(role) && art.created_by !== user?.id) {
      toast('يمكنك تعديل منشوراتك الخاصة فقط.', 'error');
      return;
    }
    setEditingAuthor(null);
    if (art.kind === 'poem') {
      setEditingArticle(null);
      setEditingPoem(art);
    } else {
      setEditingPoem(null);
      setEditingArticle(art);
    }
  }, [role, user?.id, toast]);

  const handleClaimFounder = async () => {
    setClaimingFounder(true);
    try {
      await bootstrapFirstFounder();
      setHasFounder(true);
      await refreshProfile();
      toast('تم تعيين حسابك بوصفه المؤسس والمدير الأعلى بنجاح وأُغلقت آلية التفعيل.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تفعيل حساب المؤسس.'), 'error');
    } finally {
      setClaimingFounder(false);
    }
  };

  const runConfirmed = async () => {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إتمام العملية.'), 'error');
    } finally {
      setConfirmBusy(false);
    }
  };

  /* ========== حالات الوصول والتحقق ========== */

  if (!isSupabaseConfigured) {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-14 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto space-y-6 animate-soft-enter">
          <div className="ios-card-lg p-7 sm:p-10 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-accent">إعداد النظام الخلفي</p>
              <h1 className="text-2xl sm:text-3xl font-bold text-ink">
                لوحة الإدارة بانتظار ربط Supabase
              </h1>
              <p className="text-sm text-ink-secondary leading-relaxed">
                تعتمد مجلة المساحة حصرياً على Supabase لإدارة المستخدمين والصلاحيات والمقالات والوسائط وسياسات الأمان (RLS). لا يُسمح بالدخول الإداري الوهمي أو عرض بيانات تجريبية بدلاً من البيانات الحقيقية.
              </p>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-ink-secondary leading-relaxed">
              <li>نفّذ ملفات SQL في <code>supabase/migrations/</code> (001 إلى 006) عبر SQL Editor.</li>
              <li>أضف <code>VITE_SUPABASE_URL</code> و <code>VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة.</li>
              <li>سجّل حساب المؤسس الأول (مصطفى ناظم محمد) وفعّله بأمان من هنا.</li>
            </ol>
            <div className="flex flex-wrap gap-3">
              <Link to="/" className="ios-tap inline-flex items-center min-h-[44px] px-6 rounded-full bg-accent text-white text-sm font-medium">
                العودة إلى الرئيسية
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || (Boolean(user) && roleLoading && !canAccessAdmin(role))) {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-16 px-4 sm:px-6 flex items-center justify-center" aria-busy="true">
        <div className="admin-glass-panel max-w-md w-full p-7 sm:p-8 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-accent animate-spin mx-auto" />
          <p className="text-base font-bold text-ink">جارٍ التحقق من صلاحيات الحساب</p>
          <p className="text-xs text-ink-muted leading-relaxed">
            لحظات قليلة وتفتح لوحة التحرير والإدارة بجميع أقسامها.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-16 px-4">
        <div className="max-w-xl mx-auto">
          <EmptyState
            icon={<ShieldCheck className="w-7 h-7" />}
            title="بوابة التحرير والإدارة"
            description="يرجى تسجيل الدخول بحساب مخوّل للوصول إلى لوحة التحكم وإدارة محتوى المساحة."
            actionLabel="تسجيل الدخول"
            actionTo="/auth"
          />
        </div>
      </div>
    );
  }

  if (!hasFounder && role !== 'founder') {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-16 px-4">
        <div className="max-w-xl mx-auto animate-soft-enter">
          <div className="ios-card-lg p-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl admin-glass-icon-box inline-flex items-center justify-center mx-auto">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-ink">تفعيل حساب المؤسس الأول</h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              لا يوجد حالياً أي حساب بصلاحية «المؤسس / المدير الأعلى» في قاعدة البيانات. يمكنك تفعيل هذا الحساب ({user.email}) الآن، وستُقفل هذه الآلية نهائياً بعد التفعيل.
            </p>
            <button
              type="button"
              disabled={claimingFounder}
              onClick={handleClaimFounder}
              className="ios-tap w-full min-h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {claimingFounder ? 'جارٍ التفعيل...' : 'تعيين هذا الحساب كمؤسس ومدير أعلى'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (roleError && !canAccessAdmin(role)) {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-16 px-4">
        <div className="max-w-xl mx-auto">
          <div className="ios-card-lg p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-ink">تعذّر التحقق من صلاحيات الحساب</h1>
            <p className="text-sm text-ink-secondary leading-relaxed">{roleError}</p>
            <button
              type="button"
              onClick={() => refreshProfile()}
              className="ios-tap px-6 min-h-[42px] rounded-full bg-accent text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة التحقق من الدور</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!canAccessAdmin(role)) {
    return (
      <div className="admin-glass-shell min-h-[calc(100vh-4rem)] py-16 px-4">
        <div className="max-w-xl mx-auto">
          <EmptyState
            icon={<ShieldCheck className="w-7 h-7" />}
            title="غير مصرّح لك بالدخول"
            description={`دورك الحالي المسجّل في قاعدة البيانات هو «${roleLabel(role)}». تقتصر لوحة التحرير على الكتّاب المساهمين والمحررين ورئيس التحرير والمؤسس.`}
            actionLabel="تقديم طلب انضمام"
            actionTo="/join"
          />
        </div>
      </div>
    );
  }

  /* ========== دوال إدارة الأقسام ========== */

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCatName('');
    setCatNameEn('');
    setCatSlug('');
    setCatDesc('');
    setCatOrder(String(categories.length + 1));
    setCatActive(true);
  };

  const startEditCategory = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setCatName(cat.name_ar);
    setCatNameEn(cat.name_en || '');
    setCatSlug(cat.slug);
    setCatDesc(cat.description || '');
    setCatOrder(String(cat.display_order ?? 0));
    setCatActive(cat.is_active);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catSlug.trim() || busy) return;
    setBusy(true);
    try {
      await saveCategory(
        {
          id: editingCategoryId ?? undefined,
          name_ar: catName,
          name_en: catNameEn,
          slug: catSlug,
          description: catDesc,
          display_order: Number(catOrder) || 0,
          is_active: catActive,
        },
        user.id
      );
      toast(editingCategoryId ? 'تم تحديث القسم بنجاح.' : 'تمت إضافة القسم بنجاح.', 'success');
      resetCategoryForm();
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ القسم.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEnsureCoreCategories = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { added, skipped } = await ensureCoreCategories(user.id);
      if (added > 0) {
        toast(`تمت إضافة ${added} من الأقسام التحريرية (وتم تخطي ${skipped} موجود مسبقاً).`, 'success');
      } else {
        toast(`جميع الأقسام التحريرية الـ ${EDITORIAL_CATEGORIES.length} موجودة مسبقاً دون تكرار.`, 'info');
      }
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إضافة الأقسام الأساسية.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const promptDeleteCategory = async (cat: Category) => {
    try {
      const count = await countArticlesInCategory(cat.id);
      setConfirmState({
        title: `حذف قسم «${cat.name_ar}»؟`,
        description:
          count > 0
            ? `يوجد ${count} مادة مرتبطة بهذا القسم. عند الحذف ستبقى المواد محفوظة لكنها ستُفك عن هذا القسم.`
            : 'سيتم حذف القسم نهائياً من قاعدة البيانات.',
        confirmLabel: 'حذف القسم',
        destructive: true,
        onConfirm: async () => {
          await deleteCategory(cat.id, user.id);
          toast('تم حذف القسم بنجاح.', 'success');
          await loadData();
        },
      });
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر فحص القسم.'), 'error');
    }
  };

  /* ========== دوال إدارة الكتّاب وهيئة التحرير ========== */

  const startEditAuthor = (a: Author, boardMember: boolean) => {
    setAuthorMode(boardMember ? 'board' : 'author');
    setEditingAuthor({ ...a });
  };

  const handleAddExistingToBoard = async () => {
    if (!selectedBoardCandidateId || busy) return;
    const candidate = authors.find((a) => a.id === selectedBoardCandidateId);
    if (!candidate) return;
    const boardCount = authors.filter((a) => a.is_editorial_board).length;
    setBusy(true);
    try {
      await saveAuthor(
        {
          ...candidate,
          display_name: candidate.display_name,
          is_editorial_board: true,
          editorial_order: boardCount + 1,
        },
        user.id
      );
      setSelectedBoardCandidateId('');
      toast(`تمت إضافة «${candidate.display_name}» إلى هيئة التحرير.`, 'success');
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إضافة العضو إلى هيئة التحرير.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthorAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingAuthor) return;
    setAuthorAvatarUploading(true);
    try {
      const asset = await uploadMediaFile(STORAGE_BUCKETS.authorAvatars, file, user.id, 'authors', editingAuthor.display_name || 'author');
      setEditingAuthor((prev) => (prev ? { ...prev, avatar_url: asset.public_url } : prev));
      toast('تم رفع صورة الكاتب بنجاح.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر رفع الصورة.'), 'error');
    } finally {
      setAuthorAvatarUploading(false);
    }
  };

  const handleSaveAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAuthor?.id || !editingAuthor?.display_name?.trim() || busy || authorAvatarUploading) return;
    setBusy(true);
    try {
      await saveAuthor(
        {
          ...editingAuthor,
          display_name: editingAuthor.display_name.trim(),
          editorial_order: editingAuthor.social_links?.editorial_order
            ? Number(editingAuthor.social_links.editorial_order)
            : undefined,
        },
        user.id
      );
      toast('تم حفظ بيانات الكاتب بنجاح.', 'success');
      setEditingAuthor(null);
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ بيانات الكاتب.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReorderBoardMember = async (member: Author, direction: -1 | 1) => {
    const board = authors
      .filter((a) => a.is_editorial_board)
      .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b));
    const idx = board.findIndex((m) => m.id === member.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= board.length || busy) return;

    const swapped = [...board];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];

    setBusy(true);
    try {
      await Promise.all(
        swapped.map((m, orderIdx) =>
          saveAuthor(
            {
              ...m,
              display_name: m.display_name,
              editorial_order: orderIdx + 1,
            },
            user.id
          )
        )
      );
      toast('تم تحديث ترتيب هيئة التحرير.', 'success');
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تغيير الترتيب.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  /* ========== دوال إدارة الوسائط ========== */

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    try {
      await uploadMediaFile(uploadBucket, file, user.id, uploadBucket);
      toast('تم رفع الملف إلى Supabase Storage.', 'success');
      await loadData();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر رفع الملف.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast('تم نسخ رابط الملف.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  /* ========== تعريف التبويبات ========== */

  const totalInReview = articlesInReview.length + poemsInReview.length;
  const totalDrafts = articleDrafts.length + poemDrafts.length;
  const totalArchived = allArchived.length;
  const pendingSubmissionsCount =
    submissions.length > 0
      ? submissions.filter((s) => s.status === 'pending' || s.status === 'under_review').length
      : stats?.submissionsPendingCount ?? 0;

  const publishedPodcastsCount = podcastEpisodes.filter((e) => e.is_published).length;
  const draftPodcastsCount = podcastEpisodes.filter((e) => !e.is_published).length;
  const publishedVideosCount = adminVideos.filter((v) => v.is_published).length;
  const publishedAudioWorksCount = audioWorks.filter((w) => w.is_published).length;
  const draftAudioWorksCount = audioWorks.filter((w) => !w.is_published).length;
  const draftVideosCount = adminVideos.filter((v) => !v.is_published).length;

  type NavGroupId =
    | 'home'
    | 'content'
    | 'articles_poems'
    | 'encyclopedia'
    | 'users_apps'
    | 'verification_perms'
    | 'research'
    | 'media'
    | 'notifications_email'
    | 'admin_tools'
    | 'ai_founder'
    | 'settings';

  const tabs: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    group: NavGroupId;
    adminOnly?: boolean;
    staffOnly?: boolean;
    founderOnly?: boolean;
    badge?: number;
  }> = [
    // 1. الرئيسية
    { id: 'overview', label: 'لوحة المعلومات', icon: LayoutDashboard, group: 'home' },
    { id: 'audit-logs', label: 'سجل النشاطات', icon: History, group: 'home', adminOnly: true },

    // 2. إدارة المحتوى
    {
      id: 'reviews',
      label: 'مراجعة المحتوى',
      icon: ClipboardCheck,
      group: 'content',
      badge: totalInReview > 0 ? totalInReview : undefined,
    },
    {
      id: 'drafts',
      label: 'مركز المسودات',
      icon: FileEdit,
      group: 'content',
      badge: totalDrafts > 0 ? totalDrafts : undefined,
    },
    { id: 'archive', label: 'الأرشيف', icon: Archive, group: 'content' },
    { id: 'categories', label: 'الأقسام التحريرية', icon: FolderKanban, group: 'content', adminOnly: true },

    // 3. المقالات والقصائد
    { id: 'articles', label: 'المقالات', icon: FileText, group: 'articles_poems' },
    { id: 'poems', label: 'القصائد', icon: Feather, group: 'articles_poems' },
    { id: 'quotes', label: 'الاقتباسات والمختارات', icon: Quote, group: 'articles_poems', staffOnly: true },

    // 4. موسوعة الشعراء والشخصيات
    { id: 'poets', label: 'الشعراء', icon: Feather, group: 'encyclopedia', staffOnly: true },
    { id: 'figures', label: 'الشخصيات', icon: UserRound, group: 'encyclopedia', staffOnly: true },
    { id: 'authors', label: 'الكتّاب', icon: Users, group: 'encyclopedia', adminOnly: true },
    { id: 'editorial-board', label: 'هيئة التحرير', icon: Award, group: 'encyclopedia', adminOnly: true },

    // 5. المستخدمون والطلبات
    {
      id: 'submissions',
      label: 'طلبات الانضمام',
      icon: UserCheck,
      group: 'users_apps',
      adminOnly: true,
      badge: pendingSubmissionsCount > 0 ? pendingSubmissionsCount : undefined,
    },
    { id: 'corrections', label: 'طلبات التصحيح', icon: Flag, group: 'users_apps', staffOnly: true },
    { id: 'comments', label: 'التعليقات', icon: MessageSquare, group: 'users_apps', adminOnly: true },

    // 6. التوثيق والصلاحيات (للمسؤول الأعلى فقط)
    { id: 'verification', label: 'شارات التوثيق', icon: Award, group: 'verification_perms', founderOnly: true },
    { id: 'users', label: 'المستخدمون والصلاحيات', icon: ShieldCheck, group: 'verification_perms', founderOnly: true },

    // 7. المصادر والبحث
    { id: 'knowledge-sources', label: 'مصادر المعلومات وAPI', icon: Globe, group: 'research', founderOnly: true },
    { id: 'batch-import', label: 'الاستيراد الجماعي', icon: Upload, group: 'research', staffOnly: true },

    // 8. الوسائط
    { id: 'media-posts', label: 'منشورات الصور والوسائط', icon: ImageIcon, group: 'media', staffOnly: true },
    { id: 'media', label: 'مكتبة الصور والوسائط', icon: Upload, group: 'media', adminOnly: true },
    { id: 'videos', label: 'إدارة الفيديوهات', icon: Video, group: 'media', staffOnly: true },
    { id: 'video-new', label: 'إضافة فيديو', icon: PlusCircle, group: 'media', staffOnly: true },
    {
      id: 'videos-published',
      label: 'الفيديوهات المنشورة',
      icon: Film,
      group: 'media',
      staffOnly: true,
      badge: publishedVideosCount > 0 ? publishedVideosCount : undefined,
    },
    {
      id: 'videos-drafts',
      label: 'مسودات المرئيات',
      icon: FileEdit,
      group: 'media',
      staffOnly: true,
      badge: draftVideosCount > 0 ? draftVideosCount : undefined,
    },

    // 9. الإشعارات والبريد
    { id: 'emails', label: 'سجل البريد والإشعارات', icon: Mail, group: 'notifications_email', adminOnly: true },

    // 10. أدوات الإدارة
    {
      id: 'recycle-bin',
      label: 'سلة المحذوفات',
      icon: Trash2,
      group: 'admin_tools',
      badge: totalArchived > 0 ? totalArchived : undefined,
    },

    // 11. أدوات الذكاء الاصطناعي (للمؤسس فقط)
    { id: 'ai-settings', label: 'مساعد الذكاء الاصطناعي', icon: ShieldCheck, group: 'ai_founder', founderOnly: true },
    { id: 'smart-editor', label: 'المحرر الذكي', icon: FileEdit, group: 'ai_founder', founderOnly: true },
    { id: 'editorial-studio', label: 'تحرير الدفعات والاستوديو', icon: FolderKanban, group: 'ai_founder', founderOnly: true },
    { id: 'discovery-center', label: 'محرك البحث والاكتشاف', icon: ShieldCheck, group: 'ai_founder', founderOnly: true },
    { id: 'global-media', label: 'إدارة ومحرك الصور', icon: Eye, group: 'ai_founder', founderOnly: true },

    // 12. إعدادات المجلة
    { id: 'settings', label: 'إعدادات المجلة', icon: Settings, group: 'settings', adminOnly: true },
    { id: 'site-control', label: 'إدارة الأزرار والأقسام', icon: SlidersHorizontal, group: 'settings', founderOnly: true },
  ];

  const navGroups: Array<{ id: NavGroupId; label: string }> = [
    { id: 'home', label: 'الرئيسية' },
    { id: 'content', label: 'إدارة المحتوى' },
    { id: 'articles_poems', label: 'المقالات والقصائد' },
    { id: 'encyclopedia', label: 'موسوعة الشعراء والشخصيات' },
    { id: 'users_apps', label: 'المستخدمون والطلبات' },
    { id: 'verification_perms', label: 'التوثيق والصلاحيات' },
    { id: 'research', label: 'المصادر والبحث' },
    { id: 'media', label: 'الوسائط' },
    { id: 'notifications_email', label: 'الإشعارات والبريد' },
    { id: 'admin_tools', label: 'أدوات الإدارة' },
    { id: 'ai_founder', label: 'أدوات الذكاء الاصطناعي (للمطور الرئيسي فقط)' },
    { id: 'settings', label: 'إعدادات المجلة' },
  ];

  const visibleTabs = tabs.filter(
    (t) =>
      (!t.founderOnly || role === 'founder') &&
      (!t.adminOnly || isAdminOrFounder(role)) &&
      (!t.staffOnly || isEditorOrHigher(role)) &&
      (t.id !== 'smart-editor' || showButton('smart_editor'))
  );
  const effectiveTab: AdminTab = visibleTabs.some((t) => t.id === tab) ? tab : 'overview';
  const activeTabMeta = visibleTabs.find((t) => t.id === effectiveTab);

  const showImportBatchBtn = (batchId: ImportBatchId): boolean => {
    if (!isSectionLoaded('articles')) return false;
    return !getImportBatchStatus(batchId, articles, completedBatches).isComplete;
  };
  const activeTabError =
    effectiveTab === 'poems' ||
    effectiveTab === 'reviews' ||
    effectiveTab === 'drafts' ||
    effectiveTab === 'archive'
      ? sectionErrors.articles
      : sectionErrors[effectiveTab];
  const dashboardTitle =
    role === 'editor'
      ? 'لوحة المحرر'
      : role === 'contributor'
      ? 'لوحة الكاتب'
      : 'لوحة التحرير والإدارة';

  const openNewArticle = () => {
    setEditingPoem(null);
    setEditingAuthor(null);
    setTab('articles');
    setEditingArticle('new');
  };

  const openNewPoem = () => {
    setEditingArticle(null);
    setEditingAuthor(null);
    setTab('poems');
    setEditingPoem('new');
  };

  const resolveLinkedPoet = (art: Article): PoetRecord | null => {
    if (art.poet_id && poetLookup.byId.has(art.poet_id)) {
      return poetLookup.byId.get(art.poet_id) ?? null;
    }
    const name = resolvePoemPoetName(art)?.trim().toLowerCase();
    if (name && poetLookup.byName.has(name)) {
      return poetLookup.byName.get(name) ?? null;
    }
    return null;
  };

  const renderContentRow = (art: Article) => {
    const isOwnItem = art.created_by === user?.id;
    const canManageItem = isAdminOrFounder(role) || isOwnItem;
    const canDeleteItem =
      isAdminOrFounder(role) ||
      (role === 'editor' && isOwnItem) ||
      (Boolean(art.is_user_submitted) && isOwnItem);
    const isPoemItem = art.kind === 'poem';
    if (isPoemItem) {
      return (
        <PoemListItem
          key={art.id}
          poem={art}
          linkedPoet={resolveLinkedPoet(art)}
          isEditorOrHigher={isEditorOrHigher(role)}
          isAdminOrFounder={isAdminOrFounder(role)}
          canManage={canManageItem}
          canDelete={canDeleteItem}
          busy={busy}
          isBusyRow={busyArticleId === art.id}
          showReviewHints={effectiveTab === 'reviews' || effectiveTab === 'drafts'}
          selectable={canManageItem && (effectiveTab === 'articles' || effectiveTab === 'poems' || effectiveTab === 'drafts')}
          selected={selectedContentIds.has(art.id)}
          onToggleSelect={toggleSelectedContent}
          onEdit={openEditorFor}
          onStatusChange={(poem, nextStatus, successMsg, errorFallback, toastType) => {
            void handleQuickStatusChange(poem, nextStatus, successMsg, errorFallback, toastType);
          }}
          onDelete={(poem) =>
            setConfirmState({
              title: `حذف قصيدة «${poem.title}»؟`,
              description: 'سيتم حذف هذه القصيدة نهائياً ولا يمكن التراجع.',
              confirmLabel: 'حذف نهائياً',
              destructive: true,
              onConfirm: async () => {
                await deleteArticle(poem.id, user.id);
                toast('تم حذف القصيدة.', 'success');
                await loadData();
              },
            })
          }
        />
      );
    }

    const displayTypeLabel = kindLabel(art.kind);
    const source = detectContentSource(art, smartEditorArticleIds);
    const wordCount = getArticleWordCount(art);
    const updatedDate = art.updated_at || art.created_at;
    const reviewMissingHints: string[] = [];
    if (effectiveTab === 'reviews' || effectiveTab === 'drafts') {
      if (!art.category_id) reviewMissingHints.push('بدون قسم');
      if (!art.cover_image_url) reviewMissingHints.push('بدون صورة غلاف');
      if (!(art.excerpt || '').trim()) reviewMissingHints.push('بدون ملخص');
      if (wordCount < 80) reviewMissingHints.push('نص قصير جداً');
    }

    const isSelectedRow = selectedContentIds.has(art.id);
    const showRowCheckbox =
      canManageItem && (effectiveTab === 'articles' || effectiveTab === 'poems' || effectiveTab === 'drafts');

    return (
      <div
        key={art.id}
        className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition-colors ${
          isSelectedRow ? 'bg-[var(--brand-accent-soft)]/45' : 'hover:bg-[var(--admin-glass-hover)]/60'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {showRowCheckbox && (
            <input
              type="checkbox"
              checked={isSelectedRow}
              onChange={() => toggleSelectedContent(art.id)}
              className="mt-4 w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
              aria-label={`تحديد ${art.title}`}
            />
          )}
          {art.cover_image_url ? (
            <img
              src={art.cover_image_url}
              alt={art.title}
              referrerPolicy="no-referrer"
              className="w-20 h-14 rounded-xl object-cover shrink-0 bg-[var(--admin-subtle-bg)] ring-1 ring-[var(--admin-glass-border)]"
            />
          ) : (
            <div className="w-20 h-14 rounded-xl shrink-0 bg-[var(--admin-subtle-bg)] ring-1 ring-[var(--admin-glass-border)] flex items-center justify-center text-ink-muted">
              <FileText className="w-5 h-5 opacity-60" />
            </div>
          )}
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-muted">
              <AdminStatusLabel label={statusLabel(art.status)} tone={articleStatusTone(art.status)} />
              {art.scheduled_at && new Date(art.scheduled_at) > new Date() && <span>· مجدول</span>}
              <span>· {displayTypeLabel}</span>
              <span className="font-medium text-ink-secondary">· {contentSourceLabel(source)}</span>
              <span>· {art.category?.name_ar || 'بدون قسم'}</span>
              {art.author?.display_name && <span>· {art.author.display_name}</span>}
            </div>
            <h3
              onClick={canManageItem ? () => openEditorFor(art) : undefined}
              className={`font-bold text-sm sm:text-[15px] text-ink truncate ${
                canManageItem ? 'cursor-pointer hover:text-accent transition-colors' : ''
              }`}
            >
              {art.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted tabular-nums">
              <span>{formatNumber(wordCount)} كلمة</span>
              <span>· أُنشئ: {formatArabicDate(art.created_at)}</span>
              {updatedDate && <span>· تحديث: {formatArabicDate(updatedDate)}</span>}
            </div>
            {reviewMissingHints.length > 0 && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                نواقص للمراجعة: {reviewMissingHints.join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {art.status === 'published' && (
            <Link
              to={`/article/${art.slug}`}
              className="ios-tap w-8 h-8 rounded-lg admin-glass-subtle-btn inline-flex items-center justify-center text-ink-secondary hover:text-accent"
              aria-label="عرض المقال"
              title="عرض المقال في الموقع"
            >
              <Eye className="w-3.5 h-3.5" />
            </Link>
          )}
          {canManageItem && isEditorOrHigher(role) && art.status === 'in_review' && (
            <>
              <AdminButton
                variant="success"
                size="sm"
                loading={busyArticleId === art.id}
                disabled={busy}
                icon={<Check className="w-3.5 h-3.5" />}
                onClick={() =>
                  void handleQuickStatusChange(
                    art,
                    'published',
                    'تم اعتماد المقال ونشره.',
                    'تعذّر اعتماد المادة.'
                  )
                }
              >
                اعتماد ونشر
              </AdminButton>
              <AdminButton
                variant="warning"
                size="sm"
                disabled={busy || busyArticleId === art.id}
                onClick={() => openEditorFor(art)}
              >
                مراجعة بملاحظة
              </AdminButton>
            </>
          )}
          {canManageItem &&
            (isAdminOrFounder(role)
              ? art.status !== 'in_review'
              : isEditorOrHigher(role) &&
                art.status !== 'in_review' &&
                art.status !== 'archived') && (
            <AdminButton
              variant={art.status === 'published' || art.status === 'archived' ? 'secondary' : 'success'}
              size="sm"
              loading={busyArticleId === art.id}
              disabled={busy}
              onClick={() => {
                const nextStatus: ArticleStatus =
                  art.status === 'published' || art.status === 'archived' ? 'draft' : 'published';
                const msg =
                  nextStatus === 'published'
                    ? 'تم نشر المقال.'
                    : art.status === 'archived'
                    ? 'تمت استعادة المادة إلى المسودات.'
                    : 'تم إرجاع المادة إلى المسودات.';
                void handleQuickStatusChange(art, nextStatus, msg, 'تعذّر تحديث الحالة.');
              }}
            >
              {art.status === 'published'
                ? 'إلغاء النشر'
                : art.status === 'archived'
                ? 'استعادة لمسودة'
                : 'نشر'}
            </AdminButton>
          )}
          {canManageItem && !isEditorOrHigher(role) && art.status === 'draft' && (
            <AdminButton
              variant="primary"
              size="sm"
              loading={busyArticleId === art.id}
              disabled={busy}
              onClick={() =>
                void handleQuickStatusChange(
                  art,
                  'in_review',
                  'أُرسل المقال للمراجعة.',
                  'تعذّر إرسال المادة.'
                )
              }
            >
              إرسال للمراجعة
            </AdminButton>
          )}
          {isAdminOrFounder(role) && art.status !== 'archived' && (
            <AdminButton
              variant="ghost"
              size="sm"
              disabled={busy || busyArticleId === art.id}
              icon={<Archive className="w-3.5 h-3.5" />}
              onClick={() =>
                void handleQuickStatusChange(
                  art,
                  'archived',
                  'تمت أرشفة المادة.',
                  'تعذّر أرشفة المادة.',
                  'info'
                )
              }
            >
              أرشفة
            </AdminButton>
          )}
          {canManageItem && (
            <AdminButton
              variant="soft"
              size="sm"
              icon={<Edit3 className="w-3.5 h-3.5" />}
              onClick={() => openEditorFor(art)}
            >
              تعديل
            </AdminButton>
          )}
          {canDeleteItem && (
            <AdminIconButton
              label={`حذف ${art.title}`}
              size="sm"
              variant="danger"
              onClick={() =>
                setConfirmState({
                  title: `حذف «${art.title}»؟`,
                  description: 'سيتم حذف هذه المادة نهائياً مع جميع كتلها النصية ولا يمكن التراجع.',
                  confirmLabel: 'حذف نهائياً',
                  destructive: true,
                  onConfirm: async () => {
                    await deleteArticle(art.id, user.id);
                    toast('تم حذف المقال.', 'success');
                    await loadData();
                  },
                })
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </AdminIconButton>
          )}
        </div>
      </div>
    );
  };

  const renderTabButton = ({
    id,
    label,
    icon: Icon,
    badge,
  }: (typeof tabs)[number]) => {
    const active = effectiveTab === id;
    const hasErr = Boolean(
      id === 'poems' || id === 'reviews' || id === 'drafts' || id === 'archive'
        ? sectionErrors.articles
        : sectionErrors[id]
    );
    return (
      <button
        key={id}
        type="button"
        onClick={() => {
          setTab(id);
          setEditingArticle(null);
          setEditingPoem(null);
          setEditingAuthor(null);
          setMobileNavOpen(false);
        }}
        className={`ios-tap w-full min-h-[40px] px-3 rounded-xl text-[13px] inline-flex items-center justify-between gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
          active ? 'admin-glass-nav-active' : 'admin-glass-nav-item font-medium'
        }`}
      >
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <Icon className="w-4 h-4 shrink-0" />
          <span className="truncate">{label}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          {badge !== undefined && (
            <span
              className={`min-w-[20px] h-5 px-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center tabular-nums ${
                active
                  ? 'bg-accent text-white'
                  : 'bg-accent-soft text-accent'
              }`}
            >
              {formatNumber(badge)}
            </span>
          )}
          {hasErr && (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
          )}
        </span>
      </button>
    );
  };

  const renderSidebarGroups = () => (
    <div className="space-y-4">
      {navGroups.map((group) => {
        const items = visibleTabs.filter((t) => t.group === group.id);
        if (items.length === 0) return null;
        return (
          <div
            key={group.id}
            className={group.id === 'home' ? 'space-y-1' : 'pt-3 border-t admin-glass-divider space-y-1'}
          >
            <p className="px-3 pb-1 text-[11px] font-semibold text-ink-muted">
              {group.label}
            </p>
            <div className="flex flex-col gap-1">{items.map(renderTabButton)}</div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="admin-glass-shell min-h-[calc(100vh-4rem)] overflow-x-clip">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 py-5 sm:py-7 space-y-5 animate-soft-enter">
        {/* Unified iOS Admin Top Header Bar */}
        <header className="admin-glass-panel px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AdminIconButton
              label="فتح قائمة أقسام لوحة الإدارة"
              size="lg"
              variant="subtle"
              className="lg:hidden"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </AdminIconButton>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
                <span className="font-semibold text-accent whitespace-nowrap shrink-0">
                  {roleLabel(role)}
                </span>
                {activeTabMeta && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span className="truncate font-medium text-ink-secondary">{activeTabMeta.label}</span>
                  </>
                )}
              </div>
              <h1 className="text-lg sm:text-2xl font-bold text-ink truncate tracking-tight">
                {dashboardTitle}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/"
              className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>المجلة</span>
            </Link>
            <AdminButton
              variant="secondary"
              size="md"
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => loadData(true)}
            >
              تحديث
            </AdminButton>
            <AdminButton
              variant="primary"
              size="md"
              icon={<Plus className="w-4 h-4" />}
              onClick={openNewArticle}
            >
              مقال جديد
            </AdminButton>
            <AdminButton
              variant="poetry"
              size="md"
              icon={<Feather className="w-3.5 h-3.5" />}
              onClick={openNewPoem}
            >
              قصيدة جديدة
            </AdminButton>
          </div>
        </header>

        {/* Mobile Slide-In Vertical Drawer (portaled to document.body to avoid any transform containing block) */}
        {typeof document !== 'undefined' &&
          createPortal(
            <div
              className={`admin-glass-drawer-tokens lg:hidden fixed inset-0 z-[100] transition-[visibility] duration-300 ${
                mobileNavOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
              }`}
              role="dialog"
              aria-modal="true"
              aria-hidden={!mobileNavOpen}
              aria-label="قائمة أقسام لوحة الإدارة"
            >
              <div
                className={`absolute inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity duration-300 ease-out ${
                  mobileNavOpen ? 'opacity-100' : 'opacity-0'
                }`}
                onClick={() => setMobileNavOpen(false)}
                aria-hidden="true"
              />
              <aside
                className={`admin-glass-drawer admin-mobile-drawer-panel fixed top-0 right-0 bottom-0 z-10 w-[min(86vw,310px)] max-w-full flex flex-col overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileNavOpen ? 'translate-x-0' : 'translate-x-full'
                }`}
              >
                <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-[max(0.95rem,env(safe-area-inset-top))] pb-3 border-b admin-glass-divider">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-accent">{roleLabel(role)}</p>
                    <p className="text-sm font-bold text-ink truncate">{dashboardTitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="إغلاق القائمة"
                    className="w-10 h-10 rounded-xl admin-glass-subtle-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav
                  aria-label="أقسام لوحة التحرير والإدارة (الجوال)"
                  className="flex-1 min-h-0 admin-mobile-drawer-scroll px-3 pt-3 pb-[max(2.25rem,env(safe-area-inset-bottom))]"
                >
                  {renderSidebarGroups()}
                </nav>
              </aside>
            </div>,
            document.body
          )}

        {/* Main Workspace: Sticky Vertical Sidebar (Desktop) + Active Content */}
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-6">
            <nav
              aria-label="أقسام لوحة التحرير والإدارة"
              className="admin-glass-sidebar p-3 max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain touch-pan-y"
            >
              {renderSidebarGroups()}
            </nav>
          </aside>

          {/* Active Panel */}
          <div className="flex-1 w-full space-y-5 min-w-0">
          {activeTabError && (
            <div className="ios-card p-4 border border-amber-500/30 bg-amber-500/5 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{activeTabError}</span>
              </div>
              <button type="button" onClick={() => loadData(true)} className="underline font-semibold shrink-0 cursor-pointer">
                إعادة المحاولة
              </button>
            </div>
          )}

          {/* محرر القصائد المستقل */}
          {editingPoem ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <PoemEditor
                key={editingPoem === 'new' ? 'poem-new' : editingPoem.id}
                initial={editingPoem === 'new' ? null : editingPoem}
                categories={categories}
                authors={authors}
                onClose={() => setEditingPoem(null)}
                onSaved={(saved) => {
                  upsertArticleInState(saved);
                  setEditingPoem(null);
                  void refreshArticlesAndStats();
                }}
              />
            </React.Suspense>
          ) : editingArticle ? (
            /* محرر المقالات المستقل */
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <ArticleEditor
                key={editingArticle === 'new' ? 'article-new' : editingArticle.id}
                initial={editingArticle === 'new' ? null : editingArticle}
                categories={categories}
                authors={authors}
                onClose={() => setEditingArticle(null)}
                onSaved={(saved) => {
                  upsertArticleInState(saved);
                  setEditingArticle(null);
                  void refreshArticlesAndStats();
                }}
              />
            </React.Suspense>
          ) : editingAuthor?.id ? (
            /* محرر الكاتب / عضو هيئة التحرير (تعديل السجلات المعتمدة فقط) */
            <form onSubmit={handleSaveAuthor} className="ios-card-lg p-6 sm:p-8 space-y-6 animate-soft-enter">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-ink">
                  {authorMode === 'board'
                    ? 'تعديل عضو هيئة التحرير'
                    : 'تعديل بيانات الكاتب'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingAuthor(null)}
                  className="p-2 rounded-full bg-surface-subtle text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="w-20 h-20 rounded-full bg-surface-subtle overflow-hidden flex items-center justify-center text-2xl font-bold text-ink shrink-0">
                  {editingAuthor.avatar_url ? (
                    <img
                      src={editingAuthor.avatar_url}
                      alt={editingAuthor.display_name || ''}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (editingAuthor.display_name || 'ك').slice(0, 1)
                  )}
                </div>
                <div className="space-y-2 flex-1 min-w-[200px]">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={authorAvatarUploading}
                      onClick={() => authorFileInputRef.current?.click()}
                      className="ios-tap px-4 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{authorAvatarUploading ? 'جارٍ الرفع...' : 'رفع صورة'}</span>
                    </button>
                    <input
                      ref={authorFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleAuthorAvatarChange}
                      className="sr-only"
                    />
                  </div>
                  <input
                    type="url"
                    dir="ltr"
                    value={editingAuthor.avatar_url ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, avatar_url: e.target.value })}
                    placeholder="أو الصق رابط الصورة https://..."
                    className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الاسم الكامل *</label>
                  <input
                    required
                    value={editingAuthor.display_name ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, display_name: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الصفة أو المنصب</label>
                  <input
                    value={editingAuthor.title ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, title: e.target.value })}
                    placeholder="مثال: رئيس التحرير / كاتب وباحث"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">المعرّف (slug اختياري)</label>
                  <input
                    dir="ltr"
                    value={editingAuthor.slug ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, slug: e.target.value })}
                    placeholder="mustafa-nazim"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">الموقع الشخصي (اختياري)</label>
                  <input
                    type="url"
                    dir="ltr"
                    value={editingAuthor.website_url ?? ''}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, website_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">نبذة مختصرة</label>
                <textarea
                  rows={3}
                  value={editingAuthor.bio ?? ''}
                  onChange={(e) => setEditingAuthor({ ...editingAuthor, bio: e.target.value })}
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">السيرة الأدبية أو الأكاديمية الكاملة</label>
                <textarea
                  rows={4}
                  value={editingAuthor.literary_biography ?? ''}
                  onChange={(e) => setEditingAuthor({ ...editingAuthor, literary_biography: e.target.value })}
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-2 hairline-t text-sm text-ink-secondary">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_editorial_board)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_editorial_board: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>عضو في هيئة التحرير</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_poet)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_poet: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>شاعر</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingAuthor.is_featured)}
                    onChange={(e) => setEditingAuthor({ ...editingAuthor, is_featured: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>كاتب مميز</span>
                </label>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={busy || authorAvatarUploading}
                  className="ios-tap min-h-[44px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'جارٍ الحفظ...' : 'حفظ البيانات'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAuthor(null)}
                  className="min-h-[44px] px-5 rounded-full bg-surface-subtle text-sm text-ink-secondary cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          ) : effectiveTab === 'overview' ? (
            /* 1. لوحة المؤسس والمدير الأعلى — بيانات حقيقية فقط */
            <React.Suspense fallback={<AdminListSkeleton rows={5} />}>
              <FounderOverviewPanel
                articles={articles}
                auditLogs={logs}
                pendingSubmissionsCount={pendingSubmissionsCount}
                usersCount={stats?.usersCount ?? 0}
                authorsCount={stats?.authorsCount ?? 0}
                editorialBoardCount={stats?.editorialBoardCount ?? 0}
                aiEnabled={askAlmasahaEnabled}
                loading={!isSectionLoaded('articles')}
                userNameById={userNameById}
                onNavigate={(nextTab) => setTab(nextTab as AdminTab)}
                onCreateArticle={() => {
                  setEditingPoem(null);
                  setEditingArticle('new');
                }}
                onCreatePoem={() => {
                  setEditingArticle(null);
                  setEditingPoem('new');
                }}
              />
            </React.Suspense>
          ) : effectiveTab === 'recycle-bin' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <RecycleBinPanel
                articles={articles}
                actorId={user.id}
                isAdminOrFounder={isAdminOrFounder(role)}
                onRefresh={() => loadData(true)}
                onToast={(msg, tone) => toast(msg, tone)}
              />
            </React.Suspense>
          ) : effectiveTab === 'knowledge-sources' && role === 'founder' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <KnowledgeSourcesPanel />
            </React.Suspense>
          ) : effectiveTab === 'batch-import' ? (
            <div className="space-y-4">
              <AdminPageHeader
                title="الاستيراد الجماعي للقصائد"
                description="استيراد القصائد والتحقق منها ومنع التكرار والتلوث قبل حفظها كمسودات."
                icon={<Upload className="w-5 h-5" />}
              />
              <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
                <PoemBatchImporter
                  existingPoems={onlyPoems}
                  onOpenPoemInEditor={(article) => {
                    upsertArticleInState(article);
                    setEditingPoem(article);
                  }}
                  onRefreshPoems={() => {
                    void refreshArticlesAndStats();
                  }}
                />
              </React.Suspense>
            </div>
          ) : effectiveTab === 'articles' ? (
            /* 2. قسم المقالات (منفصل تماماً عن القصائد) */
            <div className="space-y-4">
              <AdminPageHeader
                title="إدارة المقالات"
                description="المقالات والحوارات والدراسات والملفات الخاصة — تفتح في محرر المقالات المستقل."
                icon={<FileText className="w-5 h-5" />}
                actions={
                  <AdminButton
                    variant="primary"
                    size="md"
                    icon={<Plus className="w-4 h-4" />}
                    onClick={openNewArticle}
                  >
                    مقال جديد
                  </AdminButton>
                }
              />

              <AdminSegmentedControl
                ariaLabel="تصفية المقالات حسب الحالة"
                value={articleFilters.status}
                onChange={(val) => setArticleFilters((prev) => ({ ...prev, status: val }))}
                options={[
                  { id: 'all', label: 'الكل', count: isSectionLoaded('articles') ? onlyArticles.length : undefined },
                  { id: 'published', label: 'المنشورة' },
                  { id: 'draft', label: 'المسودات' },
                  { id: 'in_review', label: 'المراجعة' },
                  { id: 'archived', label: 'المؤرشفة' },
                ]}
              />

              <ContentFilterBar
                value={articleFilters}
                onChange={setArticleFilters}
                onReset={() => setArticleFilters(createInitialFilterState())}
                categories={categories}
                totalCount={onlyArticles.length}
                filteredCount={filteredArticles.length}
                searchPlaceholder="ابحث بالعنوان أو الكلمات المفتاحية أو الكاتب أو القسم..."
                showKindFilter={true}
                kindOptions={['article', 'dialogue', 'investigation', 'dossier']}
                showStatusFilter={true}
                showSourceFilter={true}
                showPublishedSort={true}
              />

              {!isSectionLoaded('articles') ? (
                <AdminListSkeleton rows={6} />
              ) : filteredArticles.length === 0 ? (
                <EmptyState
                  icon={<FileText className="w-7 h-7" />}
                  title="لا توجد مقالات مطابقة"
                  description={
                    onlyArticles.length > 0
                      ? 'جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع المقالات.'
                      : 'ابدأ بكتابة مقال جديد وسيُحفظ مباشرة في قاعدة البيانات.'
                  }
                  actionLabel={onlyArticles.length > 0 ? 'إعادة ضبط الفلاتر' : 'مقال جديد'}
                  onAction={
                    onlyArticles.length > 0
                      ? () => setArticleFilters(createInitialFilterState())
                      : openNewArticle
                  }
                />
              ) : (
                <>
                  {isEditorOrHigher(role) && (
                    <BulkActionBar
                      selectedCount={
                        filteredArticles.filter(
                          (a) => selectedContentIds.has(a.id) && (isAdminOrFounder(role) || a.created_by === user.id)
                        ).length
                      }
                      visibleCount={
                        filteredArticles.filter((a) => isAdminOrFounder(role) || a.created_by === user.id).length
                      }
                      draftsCount={
                        filteredArticles.filter(
                          (a) => a.status === 'draft' && (isAdminOrFounder(role) || a.created_by === user.id)
                        ).length
                      }
                      onSelectAll={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredArticles
                              .filter((a) => isAdminOrFounder(role) || a.created_by === user.id)
                              .map((a) => a.id)
                          )
                        )
                      }
                      onSelectDrafts={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredArticles
                              .filter((a) => a.status === 'draft' && (isAdminOrFounder(role) || a.created_by === user.id))
                              .map((a) => a.id)
                          )
                        )
                      }
                      onClearSelection={() => setSelectedContentIds(new Set())}
                      onBulkPublish={() => setBulkPublishOpen(true)}
                      onBulkDelete={() => setBulkDeleteOpen(true)}
                      deleteLabel="نقل للسلة"
                    />
                  )}
                  <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {filteredArticles.slice(0, visibleLimits.articles).map(renderContentRow)}
                  </div>
                  {filteredArticles.length > visibleLimits.articles && (
                    <div className="flex justify-center pt-2">
                      <AdminButton variant="soft" size="sm" onClick={() => showMoreRows('articles')}>
                        عرض المزيد ({formatNumber(filteredArticles.length - visibleLimits.articles)} متبقية)
                      </AdminButton>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : effectiveTab === 'poems' ? (
            /* 3. قسم القصائد (منفصل تماماً عن المقالات) */
            <div className="space-y-4">
              <AdminPageHeader
                title="إدارة القصائد"
                description="عرض أدبي منظم للشعر الفصيح والشعر الشعبي العراقي مع ربط مباشر بملفات الشعراء في الموسوعة."
                icon={<Feather className="w-5 h-5" />}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminSegmentedControl
                      ariaLabel="عرض قسم القصائد"
                      size="sm"
                      value={poemsSubTab}
                      onChange={setPoemsSubTab}
                      options={[
                        { id: 'list', label: 'سجل القصائد', count: isSectionLoaded('articles') ? onlyPoems.length : undefined },
                        { id: 'import', label: 'استيراد القصائد' },
                      ]}
                    />
                    <AdminButton
                      variant="poetry"
                      size="md"
                      icon={<Feather className="w-3.5 h-3.5" />}
                      onClick={openNewPoem}
                    >
                      قصيدة جديدة
                    </AdminButton>
                  </div>
                }
              />

              {poemsSubTab === 'import' ? (
                <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
                  <PoemBatchImporter
                    existingPoems={onlyPoems}
                    onOpenPoemInEditor={(article) => {
                      upsertArticleInState(article);
                      setEditingPoem(article);
                    }}
                    onRefreshPoems={() => {
                      void refreshArticlesAndStats();
                    }}
                  />
                </React.Suspense>
              ) : (
                <>

              {/* Poetry Specialty Filter */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setPoemFilters((prev) => ({ ...prev, poetrySpecialty: 'all' }))}
                  className={`ios-tap min-h-[34px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                    poemFilters.poetrySpecialty === 'all'
                      ? 'bg-accent text-white border-accent'
                      : 'bg-surface text-ink-secondary border-divider hover:text-ink'
                  }`}
                >
                  جميع الاختصاصات{isSectionLoaded('articles') ? ` (${onlyPoems.length})` : ''}
                </button>
                {POETRY_SPECIALTIES.map((sp) => {
                  const count = onlyPoems.filter((p) => inferPoetrySpecialty(p) === sp).length;
                  const active = poemFilters.poetrySpecialty === sp;
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setPoemFilters((prev) => ({ ...prev, poetrySpecialty: sp }))}
                      className={`ios-tap min-h-[34px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                        active
                          ? 'bg-accent text-white border-accent'
                          : 'bg-surface text-ink-secondary border-divider hover:text-ink'
                      }`}
                    >
                      {sp}{isSectionLoaded('articles') ? ` (${count})` : ''}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
                {([
                  { id: 'all', label: 'الكل' },
                  { id: 'published', label: 'المنشورة' },
                  { id: 'draft', label: 'المسودات' },
                  { id: 'in_review', label: 'المراجعة' },
                  { id: 'archived', label: 'المؤرشفة' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPoemFilters((prev) => ({ ...prev, status: f.id }))}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      poemFilters.status === f.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <ContentFilterBar
                value={poemFilters}
                onChange={(next) => setPoemFilters({ ...next, kind: 'poem' })}
                onReset={() => setPoemFilters(createInitialFilterState({ kind: 'poem' }))}
                categories={categories}
                totalCount={onlyPoems.length}
                filteredCount={filteredPoems.length}
                searchPlaceholder="ابحث بالعنوان أو الشاعر أو البحر أو الكلمات المفتاحية..."
                showKindFilter={false}
                showStatusFilter={true}
                showSourceFilter={true}
                showPoetrySpecialtyFilter={true}
                showPublishedSort={true}
              />

              {!isSectionLoaded('articles') ? (
                <AdminListSkeleton rows={6} />
              ) : filteredPoems.length === 0 ? (
                <EmptyState
                  icon={<Feather className="w-7 h-7" />}
                  title="لا توجد قصائد مطابقة"
                  description={
                    onlyPoems.length > 0
                      ? 'جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع القصائد.'
                      : 'أضف قصيدة فصيحة أو شعبية عراقية من خلال محرر الشعر المستقل.'
                  }
                  actionLabel={onlyPoems.length > 0 ? 'إعادة ضبط الفلاتر' : 'قصيدة جديدة'}
                  onAction={
                    onlyPoems.length > 0
                      ? () => setPoemFilters(createInitialFilterState({ kind: 'poem' }))
                      : openNewPoem
                  }
                />
              ) : (
                <>
                  {isEditorOrHigher(role) && (
                    <BulkActionBar
                      selectedCount={
                        filteredPoems.filter(
                          (p) => selectedContentIds.has(p.id) && (isAdminOrFounder(role) || p.created_by === user.id)
                        ).length
                      }
                      visibleCount={
                        filteredPoems.filter((p) => isAdminOrFounder(role) || p.created_by === user.id).length
                      }
                      draftsCount={
                        filteredPoems.filter(
                          (p) => p.status === 'draft' && (isAdminOrFounder(role) || p.created_by === user.id)
                        ).length
                      }
                      onSelectAll={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredPoems
                              .filter((p) => isAdminOrFounder(role) || p.created_by === user.id)
                              .map((p) => p.id)
                          )
                        )
                      }
                      onSelectDrafts={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredPoems
                              .filter((p) => p.status === 'draft' && (isAdminOrFounder(role) || p.created_by === user.id))
                              .map((p) => p.id)
                          )
                        )
                      }
                      onClearSelection={() => setSelectedContentIds(new Set())}
                      onBulkPublish={() => setBulkPublishOpen(true)}
                      onBulkDelete={() => setBulkDeleteOpen(true)}
                      deleteLabel="نقل للسلة"
                    />
                  )}
                  <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {filteredPoems.slice(0, visibleLimits.poems).map(renderContentRow)}
                  </div>
                  {filteredPoems.length > visibleLimits.poems && (
                    <div className="flex justify-center pt-2">
                      <AdminButton variant="soft" size="sm" onClick={() => showMoreRows('poems')}>
                        عرض المزيد ({formatNumber(filteredPoems.length - visibleLimits.poems)} متبقية)
                      </AdminButton>
                    </div>
                  )}
                </>
              )}
                </>
              )}
            </div>
          ) : effectiveTab === 'reviews' ? (
            /* 4. المراجعات الموحدة + استكمال النواقص دفعة واحدة */
            <div className="space-y-4">
              <AdminPageHeader
                title="المراجعات واستكمال النواقص"
                description="قائمة موحدة للمحتوى بانتظار المراجعة مع تحديد النواقص بدقة، وأداة استكمال جماعي للشعراء والشخصيات دون نشر تلقائي."
                icon={<ClipboardCheck className="w-5 h-5" />}
                actions={
                  <AdminSegmentedControl
                    ariaLabel="نوع المراجعة"
                    value={reviewKindTab}
                    onChange={setReviewKindTab}
                    options={[
                      { id: 'articles', label: 'المقالات', count: isSectionLoaded('articles') ? articlesInReview.length : undefined },
                      { id: 'poems', label: 'القصائد', count: isSectionLoaded('articles') ? poemsInReview.length : undefined },
                      ...(isEditorOrHigher(role) ? [{ id: 'enrich' as const, label: 'استكمال النواقص' }] : []),
                      ...(isEditorOrHigher(role) ? [{ id: 'audit' as const, label: 'تدقيق الحقائق' }] : []),
                    ]}
                  />
                }
              />

              {reviewKindTab === 'enrich' && isEditorOrHigher(role) ? (
                <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
                  <BatchEnrichmentPanel />
                </React.Suspense>
              ) : reviewKindTab === 'audit' && isEditorOrHigher(role) ? (
                <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
                  <FactCheckAuditCenter
                    articles={articles}
                    onNavigateTab={(target) => {
                      setTab(target === 'works' ? 'poets' : target);
                    }}
                  />
                </React.Suspense>
              ) : (
                <>
                  <ContentFilterBar
                    value={reviewFilters}
                    onChange={setReviewFilters}
                    onReset={() => setReviewFilters(createInitialFilterState({ status: 'in_review' }))}
                    categories={categories}
                    totalCount={reviewBaseItems.length}
                    filteredCount={filteredReviews.length}
                    searchPlaceholder={
                      reviewKindTab === 'articles'
                        ? 'ابحث في مراجعة المقالات بالعنوان أو الكلمات المفتاحية...'
                        : 'ابحث في مراجعة القصائد بالعنوان أو الشاعر أو الكلمات المفتاحية...'
                    }
                    showKindFilter={reviewKindTab === 'articles'}
                    kindOptions={['article', 'dialogue', 'investigation', 'dossier']}
                    showStatusFilter={false}
                    showSourceFilter={true}
                    showPoetrySpecialtyFilter={reviewKindTab === 'poems'}
                    showPublishedSort={false}
                  />

                  {!isSectionLoaded('articles') ? (
                    <AdminListSkeleton rows={4} />
                  ) : filteredReviews.length === 0 ? (
                    <EmptyState
                      icon={<ClipboardCheck className="w-7 h-7" />}
                      title={
                        reviewBaseItems.length > 0
                          ? 'لا توجد مواد مراجعة مطابقة للفلاتر'
                          : reviewKindTab === 'articles'
                          ? 'لا توجد مقالات بانتظار المراجعة'
                          : 'لا توجد قصائد بانتظار المراجعة'
                      }
                      description={
                        reviewBaseItems.length > 0
                          ? 'جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع المواد.'
                          : reviewKindTab === 'articles'
                          ? 'جميع المقالات المرسلة للمراجعة تم البت فيها أو لم يُرسل شيء بعد.'
                          : 'جميع القصائد المرسلة لمراجعة الشعر تم البت فيها أو لم يُرسل شيء بعد.'
                      }
                      actionLabel={reviewBaseItems.length > 0 ? 'إعادة ضبط الفلاتر' : undefined}
                      onAction={
                        reviewBaseItems.length > 0
                          ? () => setReviewFilters(createInitialFilterState({ status: 'in_review' }))
                          : undefined
                      }
                    />
                  ) : (
                    <>
                      <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                        {filteredReviews.slice(0, visibleLimits.reviews).map(renderContentRow)}
                      </AdminSurface>
                      {filteredReviews.length > visibleLimits.reviews && (
                        <div className="flex justify-center pt-2">
                          <AdminButton variant="soft" size="sm" onClick={() => showMoreRows('reviews')}>
                            عرض المزيد ({formatNumber(filteredReviews.length - visibleLimits.reviews)} متبقية)
                          </AdminButton>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          ) : effectiveTab === 'drafts' ? (
            /* 5. المسودات (مسودات المقالات مفصولة عن مسودات القصائد + فصل المحرر الذكي عن اليدوي والمستورد) */
            <div className="space-y-4">
              <AdminPageHeader
                title="المسودات"
                description="تابع مسوداتك وأعمالك قيد الإعداد قبل إرسالها للمراجعة أو نشرها."
                icon={<FileEdit className="w-5 h-5" />}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminSegmentedControl
                      ariaLabel="نوع المسودات"
                      value={draftKindTab}
                      onChange={setDraftKindTab}
                      options={[
                        { id: 'articles', label: 'مسودات المقالات', count: isSectionLoaded('articles') ? articleDrafts.length : undefined },
                        { id: 'poems', label: 'مسودات القصائد', count: isSectionLoaded('articles') ? poemDrafts.length : undefined },
                      ]}
                    />
                    {isAdminOrFounder(role) && (
                      <AdminButton
                        variant="danger"
                        size="sm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setDraftsResetOpen(true)}
                      >
                        تصفير المسودات (بنسخة احتياطية)
                      </AdminButton>
                    )}
                  </div>
                }
              />
              {((isEditorOrHigher(role) && draftKindTab === 'articles' && user && (showImportBatchBtn('b1') || showImportBatchBtn('b2') || showImportBatchBtn('b3') || showImportBatchBtn('b4') || showImportBatchBtn('poetry25'))) ||
                (isEditorOrHigher(role) && draftKindTab === 'poems' && user && showImportBatchBtn('poetry100'))) && (
                <AdminSurface padding="sm" className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-ink-muted ml-1">استيراد الدفعات الجاهزة:</span>
                  {isEditorOrHigher(role) && draftKindTab === 'articles' && user && (
                    <>
                      {showImportBatchBtn('b1') && (
                        <button
                          type="button"
                          disabled={importingDraftBatch !== null}
                          onClick={async () => {
                            setImportingDraftBatch('b1');
                            try {
                              const { EDITORIAL_LIBRARY_BATCH_01, importEditorialDraftBatch } =
                                await import('../data/editorialLibrary');
                              const result = await importEditorialDraftBatch({
                                batch: EDITORIAL_LIBRARY_BATCH_01,
                                categories,
                                existingArticles: articles,
                                actorId: user.id,
                              });
                              if (result.failed === 0 && result.missingCategories.length === 0) {
                                markBatchComplete('b1');
                              }
                              if (result.added > 0) {
                                toast(
                                  `تمت إضافة ${result.added} مسودة تحريرية للمراجعة${
                                    result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : ''
                                  }.`,
                                  'success'
                                );
                                await loadData();
                              } else if (result.missingCategories.length > 0 && result.failed === 0) {
                                toast(
                                  'بعض الأقسام المعتمدة غير مفعّلة بعد في قاعدة البيانات؛ فعّلها من تبويب الأقسام أولاً ثم أعد الاستيراد.',
                                  'error'
                                );
                              } else if (result.failed > 0) {
                                toast(
                                  `تعذّر حفظ ${result.failed} مسودة (تحقق من صلاحيات الحساب واتصال Supabase).`,
                                  'error'
                                );
                              } else {
                                toast('جميع مسودات الدفعة الأولى موجودة مسبقاً وأُخفيت بطاقة الاستيراد.', 'info');
                              }
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر استيراد دفعة المسودات التحريرية.'),
                                'error'
                              );
                            } finally {
                              setImportingDraftBatch(null);
                            }
                          }}
                          className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-accent/10 text-ink text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {importingDraftBatch === 'b1'
                            ? 'جارٍ الاستيراد…'
                            : 'استيراد دفعة المسودات (16)'}
                        </button>
                      )}
                      {showImportBatchBtn('b2') && (
                        <button
                          type="button"
                          disabled={importingDraftBatch !== null}
                          onClick={async () => {
                            setImportingDraftBatch('b2');
                            try {
                              const { EDITORIAL_LIBRARY_BATCH_02, importEditorialDraftBatch } =
                                await import('../data/editorialLibrary');
                              const result = await importEditorialDraftBatch({
                                batch: EDITORIAL_LIBRARY_BATCH_02,
                                categories,
                                existingArticles: articles,
                                actorId: user.id,
                              });
                              if (result.failed === 0 && result.missingCategories.length === 0) {
                                markBatchComplete('b2');
                              }
                              if (result.added > 0) {
                                toast(
                                  `تمت إضافة ${result.added} مقالات مطوّلة (الدفعة 2) كمسودات للمراجعة${
                                    result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : ''
                                  }.`,
                                  'success'
                                );
                                await loadData();
                              } else if (result.missingCategories.length > 0 && result.failed === 0) {
                                toast(
                                  'بعض الأقسام المعتمدة غير مفعّلة بعد في قاعدة البيانات؛ فعّلها من تبويب الأقسام أولاً ثم أعد الاستيراد.',
                                  'error'
                                );
                              } else if (result.failed > 0) {
                                toast(
                                  `تعذّر حفظ ${result.failed} مسودة من الدفعة الثانية (تحقق من صلاحيات الحساب واتصال Supabase).`,
                                  'error'
                                );
                              } else {
                                toast('مسودات الدفعة الثانية موجودة مسبقاً وأُخفيت بطاقة الاستيراد.', 'info');
                              }
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر استيراد مسودات الدفعة الثانية.'),
                                'error'
                              );
                            } finally {
                              setImportingDraftBatch(null);
                            }
                          }}
                          className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-accent/10 text-ink text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {importingDraftBatch === 'b2'
                            ? 'جارٍ الاستيراد…'
                            : 'استيراد الدفعة 2 (3 مطوّلة)'}
                        </button>
                      )}
                      {showImportBatchBtn('b3') && (
                        <button
                          type="button"
                          disabled={importingDraftBatch !== null}
                          onClick={async () => {
                            setImportingDraftBatch('b3');
                            try {
                              let activeCategories = categories;
                              const hasFiguresCat = activeCategories.some(
                                (c) => c.slug.trim().toLowerCase() === 'iraqi-arab-figures'
                              );
                              if (!hasFiguresCat && isAdminOrFounder(role)) {
                                await ensureCoreCategories(user.id);
                                activeCategories = await fetchCategories(true);
                                setCategories(activeCategories);
                              }
                              const { EDITORIAL_LIBRARY_BATCH_03, importEditorialDraftBatch } =
                                await import('../data/editorialLibrary');
                              const result = await importEditorialDraftBatch({
                                batch: EDITORIAL_LIBRARY_BATCH_03,
                                categories: activeCategories,
                                existingArticles: articles,
                                actorId: user.id,
                              });
                              if (result.failed === 0 && result.missingCategories.length === 0) {
                                markBatchComplete('b3');
                              }
                              if (result.added > 0) {
                                toast(
                                  `تمت إضافة ${result.added} مقالاً من ملف «الشخصيات» كمسودات للمراجعة${
                                    result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : ''
                                  }.`,
                                  'success'
                                );
                                await loadData();
                              } else if (result.missingCategories.length > 0 && result.failed === 0) {
                                toast(
                                  'قسم «الشخصيات» (iraqi-arab-figures) غير مفعّل بعد في قاعدة البيانات؛ فعّله من تبويب الأقسام (زر تجهيز الأقسام) أو شغّل الترحيل 007 ثم أعد الاستيراد.',
                                  'error'
                                );
                              } else if (result.failed > 0) {
                                toast(
                                  `تعذّر حفظ ${result.failed} مسودة من ملف الشخصيات (تحقق من صلاحيات الحساب واتصال Supabase).`,
                                  'error'
                                );
                              } else {
                                toast('جميع مقالات ملف «الشخصيات» موجودة مسبقاً وأُخفيت بطاقة الاستيراد.', 'info');
                              }
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر استيراد ملف الشخصيات.'),
                                'error'
                              );
                            } finally {
                              setImportingDraftBatch(null);
                            }
                          }}
                          className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-amber-700/12 hover:bg-amber-700/20 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {importingDraftBatch === 'b3'
                            ? 'جارٍ الاستيراد…'
                            : 'استيراد ملف الشخصيات (12)'}
                        </button>
                      )}
                      {showImportBatchBtn('b4') && (
                        <button
                          type="button"
                          disabled={importingDraftBatch !== null}
                          onClick={async () => {
                            setImportingDraftBatch('b4');
                            try {
                              const { EDITORIAL_LIBRARY_BATCH_04, importEditorialDraftBatch } =
                                await import('../data/editorialLibrary');
                              const result = await importEditorialDraftBatch({
                                batch: EDITORIAL_LIBRARY_BATCH_04,
                                categories,
                                existingArticles: articles,
                                actorId: user.id,
                              });
                              if (result.failed === 0 && result.missingCategories.length === 0) {
                                markBatchComplete('b4');
                              }
                              if (result.added > 0) {
                                toast(
                                  `تمت إضافة ${result.added} مقالاً مطوّلاً (الدفعة 4: #32–#43) كمسودات للمراجعة${
                                    result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : ''
                                  }.`,
                                  'success'
                                );
                                await loadData();
                              } else if (result.missingCategories.length > 0 && result.failed === 0) {
                                toast(
                                  'بعض الأقسام المعتمدة غير مفعّلة بعد في قاعدة البيانات؛ فعّلها من تبويب الأقسام أولاً ثم أعد الاستيراد.',
                                  'error'
                                );
                              } else if (result.failed > 0) {
                                toast(
                                  `تعذّر حفظ ${result.failed} مسودة من الدفعة الرابعة (تحقق من صلاحيات الحساب واتصال Supabase).`,
                                  'error'
                                );
                              } else {
                                toast('جميع مقالات الدفعة الرابعة (#32–#43) موجودة مسبقاً وأُخفيت بطاقة الاستيراد.', 'info');
                              }
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر استيراد مسودات الدفعة الرابعة.'),
                                'error'
                              );
                            } finally {
                              setImportingDraftBatch(null);
                            }
                          }}
                          className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-emerald-700/12 hover:bg-emerald-700/20 text-emerald-900 dark:text-emerald-200 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {importingDraftBatch === 'b4'
                            ? 'جارٍ الاستيراد…'
                            : 'استيراد الدفعة 4 (12 مطوّلة)'}
                        </button>
                      )}
                      {showImportBatchBtn('poetry25') && (
                        <button
                          type="button"
                          disabled={importingDraftBatch !== null}
                          onClick={async () => {
                            setImportingDraftBatch('poetry25');
                            try {
                              const { EDITORIAL_LIBRARY_POETRY_COLLECTION, importEditorialDraftBatch } =
                                await import('../data/editorialLibrary');
                              const result = await importEditorialDraftBatch({
                                batch: EDITORIAL_LIBRARY_POETRY_COLLECTION,
                                categories,
                                existingArticles: articles,
                                actorId: user.id,
                              });
                              if (result.failed === 0 && result.missingCategories.length === 0) {
                                markBatchComplete('poetry25');
                              }
                              if (result.added > 0) {
                                const skippedNote =
                                  result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : '';
                                const failedNote =
                                  result.failed > 0 ? ` — تعذّر حفظ ${result.failed}` : '';
                                toast(
                                  `تمت إضافة ${result.added} مادة من المجموعة الشعرية كمسودات للمراجعة${skippedNote}${failedNote}.`,
                                  result.failed > 0 ? 'info' : 'success'
                                );
                                await loadData();
                              } else if (result.missingCategories.length > 0 && result.failed === 0) {
                                toast(
                                  `بعض الأقسام المعتمدة غير مفعّلة بعد في قاعدة البيانات (${result.missingCategories.join('، ')})؛ فعّلها من تبويب الأقسام أولاً ثم أعد الاستيراد.`,
                                  'error'
                                );
                              } else if (result.failed > 0) {
                                toast(
                                  `تعذّر حفظ ${result.failed} مسودة من المجموعة الشعرية (تحقق من صلاحيات الحساب واتصال Supabase).`,
                                  'error'
                                );
                              } else {
                                toast(
                                  'جميع مواد المجموعة الشعرية (25 قصيدة) موجودة مسبقاً وأُخفيت بطاقة الاستيراد.',
                                  'info'
                                );
                              }
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر استيراد مسودات المجموعة الشعرية.'),
                                'error'
                              );
                            } finally {
                              setImportingDraftBatch(null);
                            }
                          }}
                          className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-indigo-700/12 hover:bg-indigo-700/20 text-indigo-900 dark:text-indigo-200 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {importingDraftBatch === 'poetry25'
                            ? 'جارٍ الاستيراد…'
                            : 'استيراد المجموعة الشعرية (25 قصيدة)'}
                        </button>
                      )}
                    </>
                  )}
                  {isEditorOrHigher(role) && draftKindTab === 'poems' && user && showImportBatchBtn('poetry100') && (
                    <button
                      type="button"
                      disabled={importingDraftBatch !== null}
                      onClick={async () => {
                        setImportingDraftBatch('poetry100');
                        try {
                          const { POETRY_LIBRARY_100, importPoetryLibraryBatch } =
                            await import('../data/poetryLibrary');
                          const result = await importPoetryLibraryBatch({
                            batch: POETRY_LIBRARY_100,
                            categories,
                            existingArticles: articles,
                            actorId: user.id,
                          });
                          if (result.failed === 0 && result.missingCategories.length === 0) {
                            markBatchComplete('poetry100');
                          }
                          if (result.added > 0) {
                            const skippedNote =
                              result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : '';
                            const failedNote =
                              result.failed > 0 ? ` — تعذّر حفظ ${result.failed}` : '';
                            toast(
                              `تمت إضافة ${result.added} قصيدة من المكتبة الشعرية كمسودات غير منشورة${skippedNote}${failedNote}.`,
                              result.failed > 0 ? 'info' : 'success'
                            );
                            await loadData();
                          } else if (result.missingCategories.length > 0 && result.failed === 0) {
                            toast(
                              `بعض أقسام الشعر غير مفعّلة بعد في قاعدة البيانات (${result.missingCategories.join('، ')})؛ فعّلها من تبويب الأقسام أولاً ثم أعد الاستيراد.`,
                              'error'
                            );
                          } else if (result.failed > 0) {
                            toast(
                              `تعذّر حفظ ${result.failed} قصيدة من المكتبة الشعرية (تحقق من صلاحيات الحساب واتصال Supabase).`,
                              'error'
                            );
                          } else {
                            toast(
                              'جميع قصائد المكتبة الشعرية (100 قصيدة) موجودة مسبقاً وأُخفيت بطاقة الاستيراد.',
                              'info'
                            );
                          }
                        } catch (err) {
                          toast(
                            formatSupabaseError(err, 'تعذّر استيراد المكتبة الشعرية (100 قصيدة).'),
                            'error'
                          );
                        } finally {
                          setImportingDraftBatch(null);
                        }
                      }}
                      className="ios-tap min-h-[34px] px-3.5 py-1.5 rounded-full bg-indigo-700/12 hover:bg-indigo-700/20 text-indigo-900 dark:text-indigo-200 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {importingDraftBatch === 'poetry100'
                        ? 'جارٍ الاستيراد…'
                        : 'استيراد المكتبة الشعرية (100 قصيدة)'}
                    </button>
                  )}
                </AdminSurface>
              )}

              {/* Independent separation: Smart Editor drafts vs Manual drafts vs Imported batches */}
              <div className="flex flex-wrap items-center gap-2">
                <AdminSegmentedControl
                  size="sm"
                  ariaLabel="مصدر المسودات"
                  value={draftSourceTab}
                  onChange={setDraftSourceTab}
                  options={[
                    { id: 'all', label: 'جميع المسودات', count: isSectionLoaded('articles') ? draftSourceCounts.all : undefined },
                    { id: 'smart_editor', label: 'المحرر الذكي', count: isSectionLoaded('articles') ? draftSourceCounts.smart_editor : undefined },
                    { id: 'manual', label: 'اليدوية', count: isSectionLoaded('articles') ? draftSourceCounts.manual : undefined },
                    { id: 'imported', label: 'المستوردة', count: isSectionLoaded('articles') ? draftSourceCounts.imported : undefined },
                  ]}
                />
              </div>

              <ContentFilterBar
                value={draftFilters}
                onChange={setDraftFilters}
                onReset={() => setDraftFilters(createInitialFilterState({ status: 'draft' }))}
                categories={categories}
                totalCount={draftSourceFilteredItems.length}
                filteredCount={filteredDrafts.length}
                searchPlaceholder={
                  draftKindTab === 'articles'
                    ? 'ابحث في المسودات بالعنوان أو الكلمات المفتاحية...'
                    : 'ابحث في مسودات القصائد بالعنوان أو الشاعر أو الكلمات المفتاحية...'
                }
                showKindFilter={draftKindTab === 'articles'}
                kindOptions={['article', 'dialogue', 'investigation', 'dossier']}
                showStatusFilter={false}
                showSourceFilter={false}
                showPoetrySpecialtyFilter={draftKindTab === 'poems'}
                showPublishedSort={false}
              />

              {!isSectionLoaded('articles') ? (
                <AdminListSkeleton rows={5} />
              ) : filteredDrafts.length === 0 ? (
                <EmptyState
                  icon={<FileEdit className="w-7 h-7" />}
                  title={
                    draftSourceFilteredItems.length > 0
                      ? 'لا توجد مسودات مطابقة للفلاتر'
                      : draftSourceTab === 'smart_editor'
                      ? 'لا توجد مسودات من المحرر الذكي حالياً'
                      : draftSourceTab === 'manual'
                      ? 'لا توجد مسودات يدوية حالياً'
                      : draftSourceTab === 'imported'
                      ? 'لا توجد مسودات مستوردة حالياً'
                      : draftKindTab === 'articles'
                      ? 'لا توجد مسودات مقالات حالياً'
                      : 'لا توجد مسودات قصائد حالياً'
                  }
                  description={
                    draftSourceFilteredItems.length > 0
                      ? 'جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع المسودات في هذه المجموعة.'
                      : draftSourceTab === 'smart_editor'
                      ? 'أي مسودة تنشئها عبر المحرر الذكي ستظهر هنا بشكل مستقل ولن تُنشر تلقائياً.'
                      : 'يمكنك حفظ أي عمل كمسودة والعودة إليه في أي وقت.'
                  }
                  actionLabel={
                    draftSourceFilteredItems.length > 0
                      ? 'إعادة ضبط الفلاتر'
                      : draftKindTab === 'articles'
                      ? 'مقال جديد'
                      : 'قصيدة جديدة'
                  }
                  onAction={
                    draftSourceFilteredItems.length > 0
                      ? () => setDraftFilters(createInitialFilterState({ status: 'draft' }))
                      : draftKindTab === 'articles'
                      ? openNewArticle
                      : openNewPoem
                  }
                />
              ) : (
                <>
                  {isEditorOrHigher(role) && (
                    <BulkActionBar
                      selectedCount={
                        filteredDrafts.filter(
                          (d) => selectedContentIds.has(d.id) && (isAdminOrFounder(role) || d.created_by === user.id)
                        ).length
                      }
                      visibleCount={
                        filteredDrafts.filter((d) => isAdminOrFounder(role) || d.created_by === user.id).length
                      }
                      draftsCount={
                        filteredDrafts.filter(
                          (d) => d.status === 'draft' && (isAdminOrFounder(role) || d.created_by === user.id)
                        ).length
                      }
                      onSelectAll={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredDrafts
                              .filter((d) => isAdminOrFounder(role) || d.created_by === user.id)
                              .map((d) => d.id)
                          )
                        )
                      }
                      onSelectDrafts={() =>
                        setSelectedContentIds(
                          new Set(
                            filteredDrafts
                              .filter((d) => d.status === 'draft' && (isAdminOrFounder(role) || d.created_by === user.id))
                              .map((d) => d.id)
                          )
                        )
                      }
                      onClearSelection={() => setSelectedContentIds(new Set())}
                      onBulkPublish={() => setBulkPublishOpen(true)}
                      onBulkDelete={() => setBulkDeleteOpen(true)}
                      deleteLabel="نقل للسلة"
                    />
                  )}
                  <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                    {filteredDrafts.slice(0, visibleLimits.drafts).map(renderContentRow)}
                  </AdminSurface>
                  {filteredDrafts.length > visibleLimits.drafts && (
                    <div className="flex justify-center pt-2">
                      <AdminButton variant="soft" size="sm" onClick={() => showMoreRows('drafts')}>
                        عرض المزيد ({formatNumber(filteredDrafts.length - visibleLimits.drafts)} متبقية)
                      </AdminButton>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : effectiveTab === 'archive' ? (
            /* 5.5 الأرشيف الموحّد (مقالات وقصائد مؤرشفة مع كامل البحث والفرز والفلاتر) */
            <div className="space-y-4">
              <AdminPageHeader
                title="الأرشيف"
                description="جميع المقالات والقصائد المؤرشفة مع إمكانية البحث والاستعادة للمسودات أو التعديل في أي وقت."
                icon={<Archive className="w-5 h-5" />}
                actions={
                  <AdminSegmentedControl
                    ariaLabel="تصفية الأرشيف"
                    value={archiveKindTab}
                    onChange={setArchiveKindTab}
                    options={[
                      { id: 'all', label: 'الكل', count: isSectionLoaded('articles') ? allArchived.length : undefined },
                      { id: 'articles', label: 'مقالات', count: isSectionLoaded('articles') ? archivedArticles.length : undefined },
                      { id: 'poems', label: 'قصائد', count: isSectionLoaded('articles') ? archivedPoems.length : undefined },
                    ]}
                  />
                }
              />

              <ContentFilterBar
                value={archiveFilters}
                onChange={setArchiveFilters}
                onReset={() => setArchiveFilters(createInitialFilterState({ status: 'archived' }))}
                categories={categories}
                totalCount={archiveBaseItems.length}
                filteredCount={filteredArchive.length}
                searchPlaceholder="ابحث في الأرشيف بالعنوان أو الكلمات المفتاحية أو الكاتب..."
                showKindFilter={archiveKindTab !== 'poems'}
                kindOptions={
                  archiveKindTab === 'articles'
                    ? ['article', 'dialogue', 'investigation', 'dossier']
                    : ['article', 'poem', 'dialogue', 'investigation', 'dossier']
                }
                showStatusFilter={false}
                showSourceFilter={true}
                showPoetrySpecialtyFilter={archiveKindTab === 'poems'}
                showPublishedSort={true}
              />

              {!isSectionLoaded('articles') ? (
                <AdminListSkeleton rows={4} />
              ) : filteredArchive.length === 0 ? (
                <EmptyState
                  icon={<Archive className="w-7 h-7" />}
                  title={
                    archiveBaseItems.length > 0
                      ? 'لا توجد مواد مؤرشفة مطابقة للفلاتر'
                      : 'الأرشيف فارغ حالياً'
                  }
                  description={
                    archiveBaseItems.length > 0
                      ? 'جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع المواد المؤرشفة.'
                      : 'أي مقال أو قصيدة تتم أرشفتها ستظهر هنا محفوظة وقابلة للاستعادة.'
                  }
                  actionLabel={archiveBaseItems.length > 0 ? 'إعادة ضبط الفلاتر' : undefined}
                  onAction={
                    archiveBaseItems.length > 0
                      ? () => setArchiveFilters(createInitialFilterState({ status: 'archived' }))
                      : undefined
                  }
                />
              ) : (
                <>
                  <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                    {filteredArchive.slice(0, visibleLimits.archive).map(renderContentRow)}
                  </AdminSurface>
                  {filteredArchive.length > visibleLimits.archive && (
                    <div className="flex justify-center pt-2">
                      <AdminButton variant="soft" size="sm" onClick={() => showMoreRows('archive')}>
                        عرض المزيد ({formatNumber(filteredArchive.length - visibleLimits.archive)} متبقية)
                      </AdminButton>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : effectiveTab === 'categories' ? (
            /* 3. الأقسام */
            <div className="space-y-5">
              <AdminPageHeader
                title="إدارة الأقسام التحريرية"
                description={`يمكنك تجهيز وتفعيل الأقسام التحريرية الـ ${EDITORIAL_CATEGORIES.length} المعتمدة بنقرة واحدة بدون أي تكرار أو حذف.`}
                actions={
                  <AdminButton
                    variant="soft"
                    size="sm"
                    disabled={busy}
                    onClick={handleEnsureCoreCategories}
                    icon={<Check className="w-3.5 h-3.5" />}
                  >
                    تجهيز الأقسام ({EDITORIAL_CATEGORIES.length})
                  </AdminButton>
                }
              />

              <form onSubmit={handleSaveCategory} className="admin-glass-panel p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    {editingCategoryId ? 'تعديل القسم' : 'إضافة قسم جديد'}
                  </h3>
                  {editingCategoryId && (
                    <button type="button" onClick={resetCategoryForm} className="text-xs text-accent cursor-pointer">
                      إلغاء التعديل
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="اسم القسم بالعربية *"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    required
                  />
                  <input
                    value={catNameEn}
                    onChange={(e) => setCatNameEn(e.target.value)}
                    placeholder="الاسم بالإنجليزية (اختياري)"
                    dir="ltr"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                  />
                  <input
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    placeholder="slug (مثال: philosophy) *"
                    dir="ltr"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                    required
                  />
                  <input
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="وصف مختصر للقسم"
                    className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                  <input
                    type="number"
                    value={catOrder}
                    onChange={(e) => setCatOrder(e.target.value)}
                    placeholder="الترتيب"
                    className="px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={catActive}
                      onChange={(e) => setCatActive(e.target.checked)}
                      className="accent-[var(--brand-accent)]"
                    />
                    <span>قسم فعّال ومرئي للقرّاء</span>
                  </label>
                  <AdminButton
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={busy}
                  >
                    {editingCategoryId ? 'حفظ التعديلات' : 'إضافة القسم'}
                  </AdminButton>
                </div>
              </form>

              <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                {!isSectionLoaded('categories') ? (
                  <AdminListSkeleton rows={5} />
                ) : categories.length === 0 ? (
                  <p className="p-8 text-center text-sm text-ink-muted">لا توجد أقسام مضافة بعد.</p>
                ) : (
                  categories.map((c) => (
                    <div key={c.id} className="p-4 flex items-center justify-between gap-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-ink">{c.name_ar}</p>
                          <AdminStatusLabel
                            label={c.is_active ? 'فعّال' : 'مخفي'}
                            tone={c.is_active ? 'success' : 'neutral'}
                          />
                        </div>
                        <p className="text-xs text-ink-muted truncate">
                          <span dir="ltr">{c.slug}</span>
                          {c.description ? ` · ${c.description}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AdminIconButton
                          label="تعديل القسم"
                          variant="subtle"
                          size="sm"
                          onClick={() => startEditCategory(c)}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </AdminIconButton>
                        <AdminIconButton
                          label="حذف القسم"
                          variant="danger"
                          size="sm"
                          onClick={() => promptDeleteCategory(c)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </AdminIconButton>
                      </div>
                    </div>
                  ))
                )}
              </AdminSurface>
            </div>
          ) : effectiveTab === 'authors' ? (
            /* 4. الكتّاب والمؤلفون — الانضمام عبر طلبات الانضمام وموافقة الإدارة فقط */
            <div className="space-y-4">
              <AdminPageHeader
                title={`الكتّاب والشعراء${isSectionLoaded('authors') ? ` (${authors.length})` : ''}`}
                description="يتم انضمام الكتّاب الجدد حصراً عبر تقديم طلب من صفحة «انضم إلى المساحة» ثم اعتماده وربط حسابه من قسم «الطلبات»."
                icon={<Users className="w-5 h-5" />}
                actions={
                  <AdminButton
                    variant="soft"
                    size="sm"
                    icon={<UserCheck className="w-3.5 h-3.5" />}
                    onClick={() => setTab('submissions')}
                  >
                    مراجعة طلبات الانضمام
                  </AdminButton>
                }
              />
              {!isSectionLoaded('authors') ? (
                <AdminListSkeleton rows={5} />
              ) : authors.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-7 h-7" />}
                  title="لا يوجد كتّاب معتمدون بعد"
                  description="أُلغيت الإضافة اليدوية للكتّاب لضمان ربط كل ملف كاتب بحساب موثّق. عند قبول طلب كاتب وتفعيل حسابه من قسم «الطلبات» سيظهر هنا تلقائياً."
                  actionLabel="الانتقال إلى طلبات الانضمام"
                  onAction={() => setTab('submissions')}
                />
              ) : (
                <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                  {authors.map((a) => (
                    <div key={a.id} className="p-4 flex items-center justify-between gap-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <AdminAvatar src={a.avatar_url} name={a.display_name} size="md" shape="circle" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-ink truncate">{a.display_name}</p>
                          <p className="text-xs text-ink-muted truncate">
                            {a.title}
                            {a.is_editorial_board ? ' · هيئة التحرير' : ''}
                            {a.is_poet ? ' · شاعر' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AdminButton
                          variant="soft"
                          size="xs"
                          onClick={() => startEditAuthor(a, false)}
                        >
                          تعديل
                        </AdminButton>
                        <AdminIconButton
                          label="حذف"
                          variant="danger"
                          size="sm"
                          onClick={() =>
                            setConfirmState({
                              title: `حذف الكاتب «${a.display_name}»؟`,
                              description: 'ستبقى مقالاته محفوظة لكنها ستُفك عن صفحة هذا الكاتب.',
                              confirmLabel: 'حذف الكاتب',
                              destructive: true,
                              onConfirm: async () => {
                                await deleteAuthor(a.id, user.id);
                                toast('تم حذف الكاتب.', 'success');
                                await loadData();
                              },
                            })
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </AdminIconButton>
                      </div>
                    </div>
                  ))}
                </AdminSurface>
              )}
            </div>
          ) : effectiveTab === 'editorial-board' ? (
            /* 5. هيئة التحرير (تُختار من الكتّاب المعتمدين على نفس جدول authors) */
            <div className="space-y-4">
              <AdminSurface padding="md" className="space-y-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-ink">
                    هيئة التحرير{isSectionLoaded('authors') ? ` (${editorialBoard.length})` : ''}
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    رتّب أعضاء هيئة التحرير وعدّل مسمياتهم ونبذهم، أو اختر كاتباً معتمداً لإدراجه ضمن الهيئة.
                  </p>
                </div>
                {authors.some((a) => !a.is_editorial_board) ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      value={selectedBoardCandidateId}
                      onChange={(e) => setSelectedBoardCandidateId(e.target.value)}
                      className="admin-select flex-1 min-w-[200px] min-h-[38px] px-3.5 text-xs"
                    >
                      <option value="">اختر كاتباً معتمداً لإضافته إلى الهيئة...</option>
                      {authors
                        .filter((a) => !a.is_editorial_board)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.display_name} ({a.title})
                          </option>
                        ))}
                    </select>
                    <AdminButton
                      variant="primary"
                      size="md"
                      disabled={!selectedBoardCandidateId || busy}
                      onClick={handleAddExistingToBoard}
                      icon={<Plus className="w-3.5 h-3.5" />}
                    >
                      إدراج في الهيئة
                    </AdminButton>
                  </div>
                ) : (
                  <p className="text-[11px] text-ink-muted">
                    لإضافة عضو جديد غير موجود في القائمة، يجب تقديم طلب انضمام واعتماده أولاً من قسم{' '}
                    <button
                      type="button"
                      onClick={() => setTab('submissions')}
                      className="text-accent font-semibold hover:underline cursor-pointer"
                    >
                      طلبات الانضمام
                    </button>
                    .
                  </p>
                )}
              </AdminSurface>
              {!isSectionLoaded('authors') ? (
                <AdminListSkeleton rows={4} />
              ) : editorialBoard.length === 0 ? (
                <EmptyState
                  icon={<Award className="w-7 h-7" />}
                  title="لم تُضف أسماء هيئة التحرير بعد"
                  description="بعد قبول طلبات الكتّاب أو المحررين وربط ملفاتهم من قسم «الطلبات»، يمكنك اختيارهم هنا ليظهروا ضمن هيئة التحرير."
                  actionLabel="الانتقال إلى طلبات الانضمام"
                  onAction={() => setTab('submissions')}
                />
              ) : (
                <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                  {editorialBoard.map((m, idx) => (
                    <div key={m.id} className="p-4 flex items-center justify-between gap-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <AdminAvatar src={m.avatar_url} name={m.display_name} size="md" shape="circle" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-ink truncate">{m.display_name}</p>
                          <p className="text-xs text-accent truncate">{m.title}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AdminIconButton
                          label="تحريك للأعلى"
                          size="sm"
                          variant="subtle"
                          disabled={idx === 0 || busy}
                          onClick={() => handleReorderBoardMember(m, -1)}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </AdminIconButton>
                        <AdminIconButton
                          label="تحريك للأسفل"
                          size="sm"
                          variant="subtle"
                          disabled={idx === editorialBoard.length - 1 || busy}
                          onClick={() => handleReorderBoardMember(m, 1)}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </AdminIconButton>
                        <AdminButton
                          variant="soft"
                          size="xs"
                          onClick={() => startEditAuthor(m, true)}
                        >
                          تعديل
                        </AdminButton>
                        <AdminIconButton
                          label="إزالة من هيئة التحرير"
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setConfirmState({
                              title: `إزالة «${m.display_name}» من هيئة التحرير؟`,
                              description: 'سيبقى العضو محفوظاً في قائمة الكتّاب لكنه لن يظهر ضمن هيئة التحرير.',
                              confirmLabel: 'إزالة من الهيئة',
                              destructive: false,
                              onConfirm: async () => {
                                await saveAuthor({ ...m, display_name: m.display_name, is_editorial_board: false }, user.id);
                                toast('تمت إزالة العضو من هيئة التحرير.', 'success');
                                await loadData();
                              },
                            })
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </AdminIconButton>
                      </div>
                    </div>
                  ))}
                </AdminSurface>
              )}
            </div>
          ) : effectiveTab === 'users' && role === 'founder' ? (
            /* 6. المستخدمون والأدوار */
            !isSectionLoaded('users') ? (
              <AdminListSkeleton rows={6} />
            ) : (
              <React.Suspense fallback={<AdminListSkeleton rows={6} />}>
                <UsersManager
                  users={users}
                  currentUserId={user.id}
                  currentRole={role}
                  initialUserId={selectedUserIdForTab}
                  onRefresh={() => loadData(true)}
                  onConfirm={(cfg) => setConfirmState(cfg)}
                />
              </React.Suspense>
            )
          ) : effectiveTab === 'submissions' ? (
            /* 7. طلبات الانضمام */
            !isSectionLoaded('submissions') ? (
              <AdminListSkeleton rows={5} />
            ) : (
              <React.Suspense fallback={<AdminListSkeleton rows={5} />}>
                <SubmissionsManager
                  submissions={submissions}
                  emailLogs={emailLogs}
                  emailMigrationMissing={emailMigrationMissing}
                  sendEmailOnArchive={sendEmailOnArchive}
                  logs={logs}
                  currentUserId={user.id}
                  currentRole={role}
                  initialSubmissionId={selectedSubmissionId}
                  onRefresh={() => loadData(true)}
                  onToggleArchiveEmail={async (enabled) => {
                    try {
                      await updateArchiveEmailSetting(enabled, user.id);
                      setSendEmailOnArchive(enabled);
                      toast(enabled ? 'تم تفعيل بريد الأرشفة.' : 'تم إيقاف بريد الأرشفة.', 'success');
                    } catch (err) {
                      toast(formatSupabaseError(err, 'تعذّر تحديث إعداد بريد الأرشفة.'), 'error');
                    }
                  }}
                  onOpenUsersTab={(targetUserId) => {
                    if (targetUserId) setSelectedUserIdForTab(targetUserId);
                    setTab('users');
                  }}
                  onConfirm={(cfg) => setConfirmState(cfg)}
                />
              </React.Suspense>
            )
          ) : effectiveTab === 'emails' ? (
            /* 7.5 سجل المراسلات البريدية */
            !isSectionLoaded('emails') ? (
              <AdminListSkeleton rows={5} />
            ) : (
              <React.Suspense fallback={<AdminListSkeleton rows={5} />}>
                <EmailLogsTab
                  logs={emailLogs}
                  submissions={submissions}
                  migrationMissing={emailMigrationMissing}
                  sendEmailOnArchive={sendEmailOnArchive}
                  currentRole={role}
                  onRefresh={() => loadData(true)}
                  onToggleArchiveEmail={async (enabled) => {
                    try {
                      await updateArchiveEmailSetting(enabled, user.id);
                      setSendEmailOnArchive(enabled);
                      toast(enabled ? 'تم تفعيل بريد الأرشفة.' : 'تم إيقاف بريد الأرشفة.', 'success');
                    } catch (err) {
                      toast(formatSupabaseError(err, 'تعذّر تحديث إعداد بريد الأرشفة.'), 'error');
                    }
                  }}
                  onOpenSubmission={(subId) => {
                    setSelectedSubmissionId(subId);
                    setTab('submissions');
                  }}
                  onConfirm={(cfg) => setConfirmState(cfg)}
                />
              </React.Suspense>
            )
          ) : effectiveTab === 'comments' ? (
            /* 8. التعليقات والبلاغات */
            <div className="space-y-6">
              <section className="space-y-3">
                <h2 className="text-lg sm:text-xl font-bold text-ink">
                  التعليقات{isSectionLoaded('comments') ? ` (${comments.length})` : ''}
                </h2>
                <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                  {!isSectionLoaded('comments') ? (
                    <AdminListSkeleton rows={4} />
                  ) : comments.length === 0 ? (
                    <p className="p-8 text-center text-sm text-ink-muted">لا توجد تعليقات حالياً.</p>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} className="p-4 flex flex-wrap items-start justify-between gap-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                        <div className="space-y-1 flex-1 min-w-[200px]">
                          <p className="text-xs text-ink-muted">
                            {c.profile?.full_name || 'عضو'} · {formatArabicDate(c.created_at)}
                            {c.is_hidden ? ' · مخفي' : ''}
                            {c.is_pinned ? ' · مثبّت' : ''}
                          </p>
                          <p className="text-sm text-ink-secondary leading-relaxed">{c.body}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <AdminButton
                            variant="secondary"
                            size="xs"
                            onClick={async () => {
                              try {
                                await moderateComment(c.id, { is_pinned: !c.is_pinned }, user.id);
                                toast(c.is_pinned ? 'تم إلغاء تثبيت التعليق.' : 'تم تثبيت التعليق.', 'success');
                                await loadData();
                              } catch (err) {
                                toast(formatSupabaseError(err, 'تعذّر تحديث التعليق.'), 'error');
                              }
                            }}
                          >
                            {c.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
                          </AdminButton>
                          <AdminButton
                            variant="secondary"
                            size="xs"
                            onClick={async () => {
                              try {
                                await moderateComment(c.id, { is_hidden: !c.is_hidden }, user.id);
                                toast(c.is_hidden ? 'تم إظهار التعليق.' : 'تم إخفاء التعليق.', 'success');
                                await loadData();
                              } catch (err) {
                                toast(formatSupabaseError(err, 'تعذّر تحديث التعليق.'), 'error');
                              }
                            }}
                          >
                            {c.is_hidden ? 'إظهار' : 'إخفاء'}
                          </AdminButton>
                          <AdminIconButton
                            label="حذف التعليق"
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              setConfirmState({
                                title: 'حذف التعليق نهائياً؟',
                                description: 'سيتم حذف هذا التعليق مع ردوده ولا يمكن التراجع.',
                                confirmLabel: 'حذف',
                                destructive: true,
                                onConfirm: async () => {
                                  await deleteAdminComment(c.id, user.id);
                                  toast('تم حذف التعليق.', 'success');
                                  await loadData();
                                },
                              })
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </AdminIconButton>
                        </div>
                      </div>
                    ))
                  )}
                </AdminSurface>
              </section>

              <section className="space-y-3">
                <h2 className="text-lg sm:text-xl font-bold text-ink">
                  البلاغات{isSectionLoaded('reports') ? ` (${reports.length})` : ''}
                </h2>
                <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                  {!isSectionLoaded('reports') ? (
                    <AdminListSkeleton rows={3} />
                  ) : reports.length === 0 ? (
                    <p className="p-8 text-center text-sm text-ink-muted">لا توجد بلاغات مفتوحة.</p>
                  ) : (
                    reports.map((r) => (
                      <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-accent">{r.target_type}</span>
                            <AdminStatusLabel label={r.status} tone={r.status === 'resolved' ? 'success' : 'warning'} />
                          </div>
                          <p className="text-sm text-ink-secondary">{r.reason}</p>
                        </div>
                        <AdminButton
                          variant="soft"
                          size="xs"
                          onClick={async () => {
                            try {
                              await resolveReport(r.id, 'resolved', 'تمت المراجعة', user.id);
                              toast('تم إغلاق البلاغ.', 'success');
                              await loadData();
                            } catch (err) {
                              toast(formatSupabaseError(err, 'تعذّر معالجة البلاغ.'), 'error');
                            }
                          }}
                        >
                          تمت المعالجة
                        </AdminButton>
                      </div>
                    ))
                  )}
                </AdminSurface>
              </section>
            </div>
          ) : effectiveTab === 'videos' ||
            effectiveTab === 'video-new' ||
            effectiveTab === 'videos-published' ||
            effectiveTab === 'videos-drafts' ? (
            !isSectionLoaded('videos') && effectiveTab !== 'video-new' ? (
              <AdminListSkeleton rows={5} />
            ) : (
              <React.Suspense fallback={<AdminListSkeleton rows={5} />}>
                <VideosManager
                  mode={
                    effectiveTab === 'video-new'
                      ? 'create'
                      : effectiveTab === 'videos-published'
                      ? 'published'
                      : effectiveTab === 'videos-drafts'
                      ? 'drafts'
                      : 'all'
                  }
                  videos={adminVideos}
                  categories={categories}
                  actorId={user.id}
                  loadError={sectionErrors.videos}
                  onRefresh={() => loadData(true)}
                  onModeChange={(nextMode) => {
                    if (nextMode === 'published') setTab('videos-published');
                    else if (nextMode === 'drafts') setTab('videos-drafts');
                    else if (nextMode === 'create') setTab('video-new');
                    else setTab('videos');
                  }}
                />
              </React.Suspense>
            )
          ) : effectiveTab === 'media' ? (
            /* 9. مكتبة الوسائط */
            <div className="space-y-5">
              <AdminPageHeader
                title={`مكتبة الوسائط${isSectionLoaded('media') ? ` (${media.length})` : ''}`}
                description="إدارة الصور والأغلفة والملفات الصوتية المرفوعة إلى حاويات تخزين المجلة."
                icon={<Upload className="w-5 h-5" />}
                actions={
                  <>
                    <select
                      value={uploadBucket}
                      onChange={(e) => setUploadBucket(e.target.value)}
                      className="admin-select min-h-[38px] px-3 text-xs"
                    >
                      <option value={STORAGE_BUCKETS.articleImages}>صور المقالات</option>
                      <option value={STORAGE_BUCKETS.articleCovers}>أغلفة المقالات</option>
                      <option value={STORAGE_BUCKETS.authorAvatars}>صور الكتّاب</option>
                      <option value={STORAGE_BUCKETS.videoCovers}>أغلفة فيديو</option>
                      <option value={STORAGE_BUCKETS.videos}>ملفات فيديو</option>
                    </select>
                    <label className="ios-tap min-h-[38px] px-3.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{busy ? 'جارٍ الرفع...' : 'رفع ملف'}</span>
                      <input type="file" onChange={handleUploadMedia} disabled={busy} className="sr-only" />
                    </label>
                  </>
                }
              />

              {!isSectionLoaded('media') ? (
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4" aria-busy="true">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <AdminSurface key={i} padding="sm" className="space-y-2.5">
                      <div className="w-full aspect-[4/3] rounded-xl bg-surface-subtle animate-pulse" />
                      <div className="h-3.5 w-2/3 rounded-md bg-surface-subtle animate-pulse" />
                    </AdminSurface>
                  ))}
                </div>
              ) : media.length === 0 ? (
                <EmptyState
                  icon={<Upload className="w-7 h-7" />}
                  title="مكتبة الوسائط فارغة"
                  description="ارفع الصور والأغلفة والملفات الصوتية إلى حاويات Supabase Storage لاستخدامها داخل المقالات."
                />
              ) : (
                <div className="space-y-4">
                  <BulkActionBar
                    selectedCount={media.filter((m) => selectedMediaIds.has(m.id)).length}
                    visibleCount={media.length}
                    canPublish={false}
                    onSelectAll={() => setSelectedMediaIds(new Set(media.map((m) => m.id)))}
                    onClearSelection={() => setSelectedMediaIds(new Set())}
                    onBulkDelete={() => setBulkMediaDeleteOpen(true)}
                    deleteLabel="حذف المحدد"
                  />
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {media.map((m) => {
                      const isSelected = selectedMediaIds.has(m.id);
                      return (
                        <AdminSurface
                          key={m.id}
                          padding="sm"
                          className={`space-y-2.5 flex flex-col transition-colors ${
                            isSelected ? 'ring-2 ring-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/30' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  setSelectedMediaIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(m.id)) next.delete(m.id);
                                    else next.add(m.id);
                                    return next;
                                  })
                                }
                                className="w-4 h-4 accent-[var(--brand-accent)] cursor-pointer"
                                aria-label={`تحديد ${m.file_name}`}
                              />
                              <span>تحديد</span>
                            </label>
                            <span className="text-[10px] text-ink-muted truncate">{m.bucket}</span>
                          </div>
                          {m.mime_type.startsWith('image/') && m.public_url && (
                            <img
                              src={m.public_url}
                              alt={m.file_name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full aspect-[4/3] object-cover rounded-xl bg-surface-subtle ring-1 ring-[var(--admin-glass-border)]"
                            />
                          )}
                          <p className="text-xs font-semibold text-ink truncate">{m.file_name}</p>
                          <div className="flex items-center justify-end gap-1 mt-auto pt-1">
                            {m.public_url && (
                              <AdminIconButton
                                label="نسخ الرابط"
                                size="sm"
                                variant="accent"
                                onClick={() => handleCopyUrl(m.public_url!)}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </AdminIconButton>
                            )}
                            <AdminIconButton
                              label="حذف"
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setConfirmState({
                                  title: 'حذف الملف من التخزين؟',
                                  description: `سيتم حذف «${m.file_name}» نهائياً من Supabase Storage بعد التأكد من عدم ارتباطه بأي مقال أو شاعر أو شخصية أو فيديو.`,
                                  confirmLabel: 'حذف الملف',
                                  destructive: true,
                                  onConfirm: async () => {
                                    await deleteMediaAsset(m, user.id);
                                    toast('تم حذف الملف.', 'success');
                                    await loadData();
                                  },
                                })
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </AdminIconButton>
                          </div>
                        </AdminSurface>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : effectiveTab === 'audit-logs' ? (
            /* 10. سجل التدقيق */
            !isSectionLoaded('audit-logs') ? (
              <AdminListSkeleton rows={6} />
            ) : (
              <React.Suspense fallback={<AdminListSkeleton rows={6} />}>
                <AuditLogsTab
                  logs={logs}
                  users={users}
                  loading={!isSectionLoaded('audit-logs')}
                  error={sectionErrors['audit-logs'] ?? null}
                  onRetry={() => void loadData(true)}
                />
              </React.Suspense>
            )
          ) : effectiveTab === 'smart-editor' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <SmartEditorPanel
                categories={categories}
                authors={authors}
                onOpenAiSettings={() => setTab('ai-settings')}
                onDraftSaved={(saved, openInEditor) => {
                  rememberSmartEditorArticleId(saved.id);
                  setSmartEditorArticleIds((prev) => {
                    const next = new Set(prev);
                    next.add(saved.id);
                    return next;
                  });
                  upsertArticleInState(saved);
                  if (openInEditor) {
                    openEditorFor(saved);
                  }
                  void refreshArticlesAndStats();
                }}
                onOpenDraftInEditor={(saved) => {
                  openEditorFor(saved);
                }}
                onViewInDrafts={(saved) => {
                  setEditingArticle(null);
                  setEditingPoem(null);
                  setDraftKindTab(saved.kind === 'poem' ? 'poems' : 'articles');
                  setDraftSourceTab('all');
                  setTab('drafts');
                }}
              />
            </React.Suspense>
          ) : effectiveTab === 'ai-settings' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <AiSettingsPanel />
            </React.Suspense>
          ) : effectiveTab === 'site-control' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <SiteControlPanel />
            </React.Suspense>
          ) : effectiveTab === 'global-media' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <GlobalImageEnginePanel />
            </React.Suspense>
          ) : effectiveTab === 'editorial-studio' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <EditorialStudioPanel />
            </React.Suspense>
          ) : effectiveTab === 'quotes' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <QuotesManager authors={authors} canDelete={isAdminOrFounder(role)} />
            </React.Suspense>
          ) : effectiveTab === 'corrections' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <CorrectionsManager />
            </React.Suspense>
          ) : effectiveTab === 'media-posts' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <MediaPostsManager articles={articles} authors={authors} canDelete={isAdminOrFounder(role)} />
            </React.Suspense>
          ) : effectiveTab === 'verification' && role === 'founder' ? (
            <React.Suspense fallback={<AdminListSkeleton rows={4} />}>
              <VerificationManager authors={authors} />
            </React.Suspense>
          ) : effectiveTab === 'poets' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <PoetsManager />
            </React.Suspense>
          ) : effectiveTab === 'figures' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <FiguresEncyclopediaManager />
            </React.Suspense>
          ) : effectiveTab === 'discovery-center' && role === 'founder' ? (
            <React.Suspense
              fallback={<AdminListSkeleton rows={4} />}
            >
              <AutonomousDiscoveryCenter />
            </React.Suspense>
          ) : (
            /* 11. إعدادات المجلة والتواصل والصفحات الرسمية + النشرة البريدية */
            <div className="space-y-5">
              <AdminSegmentedControl
                ariaLabel="أقسام الإعدادات"
                value={settingsTab}
                onChange={setSettingsTab}
                options={[
                  { id: 'general', label: 'عام' },
                  { id: 'homepage', label: 'الصفحة الرئيسية' },
                  { id: 'contact', label: 'اتصل بنا' },
                  { id: 'about', label: 'من نحن' },
                  { id: 'policies', label: 'السياسات' },
                  { id: 'social', label: 'التواصل الاجتماعي' },
                  { id: 'seo', label: 'SEO' },
                  { id: 'newsletter', label: 'النشرة', count: isSectionLoaded('newsletter') ? subscribers.length : undefined },
                ]}
              />

              {settingsTab === 'newsletter' ? (
                <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
                  {!isSectionLoaded('newsletter') ? (
                    <AdminListSkeleton rows={4} />
                  ) : subscribers.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <Mail className="w-6 h-6 text-ink-muted mx-auto" />
                      <p className="text-sm text-ink-muted">لا يوجد مشتركون في النشرة البريدية بعد.</p>
                    </div>
                  ) : (
                    subscribers.map((sub) => (
                      <div key={sub.id} className="p-4 flex items-center justify-between text-xs gap-3 hover:bg-[var(--admin-glass-hover)] transition-colors">
                        <span dir="ltr" className="text-ink font-medium truncate">
                          {sub.email}
                        </span>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          <AdminStatusLabel
                            label={sub.status === 'active' ? 'فعّال' : 'ملغى'}
                            tone={sub.status === 'active' ? 'success' : 'neutral'}
                          />
                          <span className="text-ink-muted">{formatArabicDate(sub.subscribed_at)}</span>
                        </span>
                      </div>
                    ))
                  )}
                </AdminSurface>
              ) : settings ? (
                <AdminSurface padding="lg" className="space-y-4">
                  {settingsTab === 'homepage' && (
                    <React.Suspense fallback={<AdminListSkeleton rows={3} />}>
                      <HomepageMediaSettingsPanel
                        value={settings.homepage_media}
                        onChange={(next) => setSettings({ ...settings, homepage_media: next })}
                        videos={adminVideos}
                      />
                    </React.Suspense>
                  )}
                  {settingsTab === 'general' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">اسم المجلة</label>
                        <input
                          value={settings.general.site_name}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, site_name: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">النص التعريفي بالمجلة</label>
                        <input
                          value={settings.general.tagline}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, tagline: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">سطر الهوية</label>
                        <input
                          value={settings.general.identity}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, identity: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">البريد الإلكتروني الرسمي</label>
                        <input
                          type="email"
                          dir="ltr"
                          value={settings.general.contact_email}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, contact_email: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص حقوق النشر</label>
                        <input
                          value={settings.general.copyright}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, copyright: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'contact' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">البريد الإلكتروني الرسمي (يُعرض في كامل الموقع)</label>
                        <input
                          type="email"
                          dir="ltr"
                          value={settings.general.contact_email}
                          onChange={(e) => setSettings({ ...settings, general: { ...settings.general, contact_email: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">مقدمة صفحة «اتصل بنا»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_note}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_note: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الاستفسارات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_inquiries}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_inquiries: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الاقتراحات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_suggestions}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_suggestions: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">نص بطاقة «الشكاوى والملاحظات»</label>
                        <textarea
                          rows={2}
                          value={settings.pages.contact_complaints}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, contact_complaints: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'about' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">النص الرئيسي في صفحة «من نحن»</label>
                        <textarea
                          rows={4}
                          value={settings.pages.about_intro}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_intro: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">رسالتنا</label>
                        <textarea
                          rows={3}
                          value={settings.pages.about_mission}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_mission: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">رؤيتنا</label>
                        <textarea
                          rows={3}
                          value={settings.pages.about_vision}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, about_vision: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'policies' && (
                    <>
                      <p className="text-xs text-ink-muted">
                        يمكنك كتابة عنوان فرعي بوضع <code>## </code> في بداية السطر مع سطر فارغ بين الأقسام.
                      </p>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «سياسة الخصوصية»</label>
                        <textarea
                          rows={7}
                          value={settings.pages.privacy_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, privacy_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «شروط الاستخدام»</label>
                        <textarea
                          rows={7}
                          value={settings.pages.terms_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, terms_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">محتوى «سياسة النشر»</label>
                        <textarea
                          rows={5}
                          value={settings.pages.editorial_policy_content}
                          onChange={(e) => setSettings({ ...settings, pages: { ...settings.pages, editorial_policy_content: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'seo' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">عنوان SEO الافتراضي</label>
                        <input
                          value={settings.seo.default_title}
                          onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, default_title: e.target.value } })}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-ink-muted">وصف SEO الافتراضي</label>
                        <textarea
                          rows={3}
                          value={settings.seo.default_description}
                          onChange={(e) => setSettings({ ...settings, seo: { ...settings.seo, default_description: e.target.value } })}
                          className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink"
                        />
                      </div>
                    </>
                  )}
                  {settingsTab === 'social' && (
                    <div className="grid sm:grid-cols-2 gap-4">
                      {(['x', 'instagram', 'youtube', 'telegram', 'facebook'] as const).map((key) => (
                        <div key={key} className="space-y-1.5">
                          <label className="text-xs font-medium text-ink-muted capitalize">{key}</label>
                          <input
                            dir="ltr"
                            value={settings.social[key] ?? ''}
                            onChange={(e) =>
                              setSettings({ ...settings, social: { ...settings.social, [key]: e.target.value } })
                            }
                            placeholder="https://..."
                            className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink text-right"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <AdminButton
                    variant="primary"
                    size="lg"
                    loading={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        if (settingsTab === 'contact') {
                          await Promise.all([
                            updateSiteSettings('general', settings.general, user.id),
                            updateSiteSettings('pages', settings.pages, user.id),
                          ]);
                        } else if (settingsTab === 'about' || settingsTab === 'policies') {
                          await updateSiteSettings('pages', settings.pages, user.id);
                        } else if (settingsTab === 'homepage') {
                          await updateSiteSettings(
                            'homepage_media',
                            (settings.homepage_media ?? DEFAULT_HOMEPAGE_MEDIA_SETTINGS) as unknown as Record<string, unknown>,
                            user.id
                          );
                        } else {
                          await updateSiteSettings(settingsTab, settings[settingsTab], user.id);
                        }
                        await refreshSettings();
                        toast('تم حفظ الإعدادات بنجاح وتحديثها في كامل الموقع.', 'success');
                      } catch (err) {
                        toast(formatSupabaseError(err, 'تعذّر حفظ الإعدادات.'), 'error');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {busy ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
                  </AdminButton>
                </AdminSurface>
              ) : !isSectionLoaded('settings') ? (
                <AdminSurface padding="lg" className="space-y-4" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="space-y-2">
                      <div className="h-3.5 w-28 rounded-md bg-surface-subtle animate-pulse" />
                      <div className="h-11 w-full rounded-xl bg-surface-subtle animate-pulse" />
                    </div>
                  ))}
                </AdminSurface>
              ) : (
                <AdminSurface padding="lg" className="text-sm text-ink-muted">تعذّر عرض الإعدادات حالياً.</AdminSurface>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Unified In-Page Confirmation Modal */}
      <AdminModal
        open={Boolean(confirmState)}
        onClose={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        title={confirmState?.title || ''}
        description={confirmState?.description}
        size="sm"
        footer={
          <div className="flex items-center gap-2.5 w-full">
            <AdminButton
              variant={confirmState?.destructive ? 'danger' : 'primary'}
              size="lg"
              loading={confirmBusy}
              className="flex-1"
              onClick={runConfirmed}
            >
              {confirmState?.confirmLabel || 'تأكيد'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="lg"
              disabled={confirmBusy}
              className="flex-1"
              onClick={() => setConfirmState(null)}
            >
              إلغاء
            </AdminButton>
          </div>
        }
      >
        <p className="text-xs text-ink-muted leading-relaxed">
          {confirmState?.destructive
            ? 'يرجى التأكيد قبل المتابعة؛ هذا الإجراء لا يمكن التراجع عنه.'
            : 'هل ترغب في المتابعة وتنفيذ هذا الإجراء الآن؟'}
        </p>
      </AdminModal>

      {bulkPublishOpen && (
        <React.Suspense fallback={null}>
          <BulkPublishModal
            open={bulkPublishOpen}
            onClose={() => setBulkPublishOpen(false)}
            sectionTitle={
              effectiveTab === 'poems'
                ? 'القصائد'
                : effectiveTab === 'drafts'
                ? draftKindTab === 'poems'
                  ? 'مسودات القصائد'
                  : 'مسودات المقالات'
                : 'المقالات'
            }
            results={articles
              .filter((a) => selectedContentIds.has(a.id) && (isAdminOrFounder(role) || a.created_by === user.id))
              .map((a) => evaluateArticleEligibility(a, articles))}
            onConfirmPublish={async (eligibleIds, onProgress) => {
              let published = 0;
              let failed = 0;
              const errors: string[] = [];
              for (let i = 0; i < eligibleIds.length; i++) {
                const id = eligibleIds[i];
                const art = articles.find((a) => a.id === id);
                if (!art || (!isAdminOrFounder(role) && art.created_by !== user.id)) {
                  onProgress(i + 1, eligibleIds.length);
                  continue;
                }
                try {
                  await updateArticleStatus(art, 'published', user.id);
                  published++;
                } catch (err) {
                  failed++;
                  errors.push(err instanceof Error ? err.message : 'تعذّر نشر العنصر.');
                }
                onProgress(i + 1, eligibleIds.length);
              }
              setSelectedContentIds(new Set());
              await loadData();
              return { published, failed, errors };
            }}
          />
        </React.Suspense>
      )}

      {bulkDeleteOpen && (
        <React.Suspense fallback={null}>
          <BulkDeleteConfirmModal
            open={bulkDeleteOpen}
            onClose={() => setBulkDeleteOpen(false)}
            title={
              effectiveTab === 'poems'
                ? 'نقل القصائد المحددة إلى سلة المحذوفات'
                : effectiveTab === 'drafts'
                ? draftKindTab === 'poems'
                  ? 'نقل مسودات القصائد المحددة إلى سلة المحذوفات'
                  : 'نقل مسودات المقالات المحددة إلى سلة المحذوفات'
                : 'نقل المقالات المحددة إلى سلة المحذوفات'
            }
            description="تُحفظ العناصر المنقولة في سلة المحذوفات (الأرشيف) مع تسجيل العملية في سجل التدقيق، ويمكن استعادتها لاحقاً."
            mode="archive"
            items={articles
              .filter((a) => selectedContentIds.has(a.id) && (isAdminOrFounder(role) || a.created_by === user.id))
              .map((a) => ({
                id: a.id,
                label: a.title,
                meta: statusLabel(a.status),
              }))}
            onConfirmDelete={async (ids, onProgress) => {
              let succeeded = 0;
              let failed = 0;
              const errors: string[] = [];
              for (let i = 0; i < ids.length; i++) {
                const id = ids[i];
                const art = articles.find((a) => a.id === id);
                if (!art || (!isAdminOrFounder(role) && art.created_by !== user.id)) {
                  onProgress(i + 1, ids.length);
                  continue;
                }
                try {
                  await updateArticleStatus(art, 'archived', user.id);
                  succeeded++;
                } catch (err) {
                  failed++;
                  errors.push(`${art.title}: ${err instanceof Error ? err.message : 'تعذّر النقل للأرشيف.'}`);
                }
                onProgress(i + 1, ids.length);
              }
              setSelectedContentIds(new Set());
              await loadData();
              return { succeeded, failed, errors };
            }}
          />
        </React.Suspense>
      )}

      {bulkMediaDeleteOpen && (
        <React.Suspense fallback={null}>
          <BulkDeleteConfirmModal
            open={bulkMediaDeleteOpen}
            onClose={() => setBulkMediaDeleteOpen(false)}
            title="حذف الملفات المحددة من مكتبة الوسائط"
            description="سيتم فحص كل ملف قبل حذفه؛ أي ملف مستخدم في مقال أو قصيدة أو شاعر أو شخصية أو فيديو سيُحتفظ به تلقائياً ولن يُحذف."
            mode="permanent"
            requirePhrase="حذف"
            items={media
              .filter((m) => selectedMediaIds.has(m.id))
              .map((m) => ({
                id: m.id,
                label: m.file_name,
                meta: m.bucket,
              }))}
            onConfirmDelete={async (ids, onProgress) => {
              let succeeded = 0;
              let failed = 0;
              const errors: string[] = [];
              for (let i = 0; i < ids.length; i++) {
                const id = ids[i];
                const asset = media.find((m) => m.id === id);
                if (!asset) {
                  onProgress(i + 1, ids.length);
                  continue;
                }
                try {
                  await deleteMediaAsset(asset, user.id);
                  succeeded++;
                } catch (err) {
                  failed++;
                  errors.push(err instanceof Error ? err.message : `تعذّر حذف «${asset.file_name}».`);
                }
                onProgress(i + 1, ids.length);
              }
              setSelectedMediaIds(new Set());
              await loadData();
              return { succeeded, failed, errors };
            }}
          />
        </React.Suspense>
      )}

      {isAdminOrFounder(role) && draftsResetOpen && (
        <React.Suspense fallback={null}>
          <DraftsResetManager
            open={draftsResetOpen}
            onClose={() => setDraftsResetOpen(false)}
            actorId={user.id}
            articles={articles}
            onResetComplete={async () => {
              await loadData();
              toast('تم تحديث لوحة المسودات بعد تنفيذ عملية التصفير الآمنة.', 'success');
            }}
          />
        </React.Suspense>
      )}
      </div>
    </div>
  );
}
