import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  BookOpen,
  ChevronDown,
  Feather,
  FileText,
  Home,
  Info,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  PenLine,
  Scale,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  User,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { useSiteControl } from '../../contexts/SiteControlContext';
import { useToast } from '../../contexts/ToastContext';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { canAccessAdmin, roleLabel } from '../../lib/utils';
import { FOUNDER_PROFILE_PATH } from '../../lib/seo';
import { EDITORIAL_CATEGORIES, getCategoryRoute } from '../../lib/editorialCategories';
import { ThemeSelector } from '../ui/ThemeSelector';
import { AppearancePanel } from '../ui/AppearancePanel';

interface SiteNavigationDrawerProps {
  open: boolean;
  onClose: () => void;
}

function BrandSymbol({ sizeClass = 'w-7 h-7' }: { sizeClass?: string }) {
  return (
    <>
      <img
        src="/almasaha-symbol-black.svg"
        alt="شعار مجلة المساحة"
        width={28}
        height={28}
        className={`${sizeClass} shrink-0 dark:hidden`}
      />
      <img
        src="/almasaha-symbol-ivory.svg"
        alt="شعار مجلة المساحة"
        width={28}
        height={28}
        className={`${sizeClass} shrink-0 hidden dark:block`}
      />
    </>
  );
}

export function SiteNavigationDrawer({ open, onClose }: SiteNavigationDrawerProps) {
  const { user, profile, role, unreadNotifications, signOut } = useAuth();
  const { settings, contactEmail } = useSiteSettings();
  const { showButton } = useSiteControl();
  const { askAlmasahaEnabled, loaded } = useAiStatus();
  const { toast } = useToast();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const prevPathRef = useRef(pathname);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    explore: true,
    participate: true,
    about: false,
    policies: false,
    account: true,
  });

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  // Close drawer automatically on route change
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (open) onClose();
    }
  }, [pathname, open, onClose]);

  // Lock background page scroll, support Escape, and move focus to close button on open
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const handleSignOut = async () => {
    await signOut();
    onClose();
    toast('تم تسجيل الخروج.', 'info');
    navigate('/');
  };

  const isStaff = Boolean(user && canAccessAdmin(role));

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `ios-tap flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
      isActive
        ? 'bg-accent text-white shadow-sm'
        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
    }`;

  const groupHeaderClass =
    'w-full flex items-center justify-between gap-2 px-3.5 py-1.5 rounded-lg text-[11px] font-semibold text-ink-muted hover:text-ink hover:bg-surface-subtle/60 transition-colors cursor-pointer';

  const siteName = settings.general.site_name || 'المساحة';
  const siteTagline =
    'مجلة ثقافية فكرية معاصرة – عراقية المنشأ – عربية الأفق – عالمية الاهتمامات.';

  return (
    <div
      className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${
        open ? 'visible' : 'invisible pointer-events-none'
      }`}
      role="dialog"
      aria-modal={open ? 'true' : undefined}
      aria-label="القائمة الجانبية لمجلة المساحة"
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 bg-slate-950/45 backdrop-blur-xs transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-in RTL Panel (from right edge) */}
      <aside
        className={`fixed top-0 right-0 bottom-0 h-dvh max-h-screen w-[min(88vw,340px)] max-w-full z-10 glass-strong hairline-l rounded-l-3xl flex flex-col overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Top bar with close button */}
        <div className="shrink-0 px-4 pt-4 pb-3 flex items-center justify-between gap-2 hairline-b">
          <span className="text-xs font-semibold text-ink-muted tracking-wide">
            القائمة الرئيسية
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="إغلاق القائمة الجانبية"
            title="إغلاق القائمة"
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-surface hairline inline-flex items-center justify-center text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Independently scrollable content */}
        <nav
          aria-label="روابط وأقسام الموقع"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-4 pb-safe"
        >
          {/* 1. هوية المجلة */}
          <section>
            <Link
              to="/"
              onClick={onClose}
              className={`ios-tap block p-3 rounded-2xl hairline transition-colors ${
                pathname === '/'
                  ? 'bg-accent-soft border-accent/25'
                  : 'bg-surface/75 hover:bg-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <BrandSymbol sizeClass="w-7 h-7" />
                  <span className="text-lg font-bold tracking-tight text-ink truncate">
                    {siteName}
                  </span>
                </span>
                <span className="text-[10px] font-semibold text-ink-muted shrink-0">
                  {settings.general.site_name_en || 'ALMASAHA'}
                </span>
              </div>
              <p className="text-[11px] text-ink-secondary leading-relaxed">
                {siteTagline}
              </p>
            </Link>
          </section>

          {/* 2. الأقسام والموسوعات */}
          {(showButton('categories') ||
            showButton('poetry') ||
            showButton('iraqi_poetry') ||
            showButton('poets') ||
            showButton('figures') ||
            showButton('authors') ||
            showButton('videos')) && (
            <section className="space-y-1 pt-2.5 hairline-t">
              <button
                type="button"
                onClick={() => toggleGroup('explore')}
                aria-expanded={openGroups.explore}
                className={groupHeaderClass}
              >
                <span>الأقسام والموسوعات</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openGroups.explore ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openGroups.explore && (
                <div className="space-y-0.5 pt-0.5">
                  {showButton('categories') && (
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1">
                        <NavLink to="/categories" onClick={onClose} className={(props) => `${linkClass(props)} flex-1`}>
                          <LayoutGrid className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                          <span>المقالات والأقسام</span>
                        </NavLink>
                        <button
                          type="button"
                          onClick={() => setCategoriesExpanded((prev) => !prev)}
                          aria-expanded={categoriesExpanded}
                          aria-label={categoriesExpanded ? 'إخفاء قائمة الأقسام' : 'عرض جميع الأقسام'}
                          className="ios-tap w-9 h-9 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${categoriesExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>
                      {categoriesExpanded && (
                        <div className="pr-5 py-1 space-y-0.5">
                          {EDITORIAL_CATEGORIES.map((cat) => (
                            <NavLink
                              key={cat.slug}
                              to={getCategoryRoute(cat.slug)}
                              onClick={onClose}
                              className={({ isActive }) =>
                                `block px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                  isActive
                                    ? 'bg-accent-soft text-accent font-semibold'
                                    : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                                }`
                              }
                            >
                              {cat.name_ar}
                            </NavLink>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {showButton('poetry') && (
                    <NavLink to="/poetry" onClick={onClose} className={linkClass}>
                      <Feather className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>الشعر الفصيح</span>
                    </NavLink>
                  )}
                  {showButton('iraqi_poetry') && (
                    <NavLink to="/iraqi-poetry" onClick={onClose} className={linkClass}>
                      <ScrollText className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>الشعر الشعبي العراقي</span>
                    </NavLink>
                  )}
                  {showButton('poets') && (
                    <NavLink to="/poets" onClick={onClose} className={linkClass}>
                      <BookOpen className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>موسوعة الشعراء</span>
                    </NavLink>
                  )}
                  {showButton('figures') && (
                    <NavLink to="/figures" onClick={onClose} className={linkClass}>
                      <UserRound className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>موسوعة الشخصيات</span>
                    </NavLink>
                  )}
                  {showButton('authors') && (
                    <NavLink to="/authors" onClick={onClose} className={linkClass}>
                      <Users className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>الكتّاب والأقلام</span>
                    </NavLink>
                  )}
                  {showButton('videos') && (
                    <NavLink to="/videos" onClick={onClose} className={linkClass}>
                      <Video className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>الفيديوهات والمرئيات</span>
                    </NavLink>
                  )}
                  {loaded && askAlmasahaEnabled && showButton('ask') && (
                    <NavLink to="/ask" onClick={onClose} className={linkClass}>
                      <MessageSquare className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>اسأل المساحة</span>
                    </NavLink>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 3. شارك معنا */}
          {(showButton('submit_poem') || showButton('join')) && (
            <section className="space-y-1 pt-2.5 hairline-t">
              <button
                type="button"
                onClick={() => toggleGroup('participate')}
                aria-expanded={openGroups.participate}
                className={groupHeaderClass}
              >
                <span>شارك معنا</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openGroups.participate ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openGroups.participate && (
                <div className="space-y-0.5 pt-0.5">
                  {showButton('submit_poem') && (
                    <NavLink to="/submit-poem" onClick={onClose} className={linkClass}>
                      <Send className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>قدّم قصيدتك</span>
                    </NavLink>
                  )}
                  {showButton('join') && (
                    <NavLink to="/join" onClick={onClose} className={linkClass}>
                      <PenLine className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>انضم إلى المساحة</span>
                    </NavLink>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 4. المجلة والتواصل */}
          <section className="space-y-1 pt-2.5 hairline-t">
            <button
              type="button"
              onClick={() => toggleGroup('about')}
              aria-expanded={openGroups.about}
              className={groupHeaderClass}
            >
              <span>المجلة والتواصل</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  openGroups.about ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openGroups.about && (
              <div className="space-y-0.5 pt-0.5">
                {showButton('about') && (
                  <NavLink to="/about" onClick={onClose} className={linkClass}>
                    <Info className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>من نحن</span>
                  </NavLink>
                )}
                {showButton('founder') && (
                  <NavLink to={FOUNDER_PROFILE_PATH} onClick={onClose} className={linkClass}>
                    <UserRound className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>المؤسس والمدير</span>
                  </NavLink>
                )}
                {showButton('editorial_board') && (
                  <NavLink to="/editorial-board" onClick={onClose} className={linkClass}>
                    <BookOpen className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>هيئة التحرير</span>
                  </NavLink>
                )}
                {showButton('contact') && (
                  <NavLink to="/contact" onClick={onClose} className={linkClass}>
                    <Mail className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>اتصل بنا</span>
                  </NavLink>
                )}
                <a
                  href={`mailto:${contactEmail}`}
                  className="ios-tap mt-1.5 flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-surface/75 hover:bg-surface hairline text-xs font-semibold text-accent transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-ink-secondary shrink-0">
                    <Mail className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span>البريد</span>
                  </span>
                  <span dir="ltr" className="truncate text-accent">
                    {contactEmail}
                  </span>
                </a>
              </div>
            )}
          </section>

          {/* 5. السياسات */}
          {showButton('policies') && (
            <section className="space-y-1 pt-2.5 hairline-t">
              <button
                type="button"
                onClick={() => toggleGroup('policies')}
                aria-expanded={openGroups.policies}
                className={groupHeaderClass}
              >
                <span>السياسات</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openGroups.policies ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openGroups.policies && (
                <div className="space-y-0.5 pt-0.5">
                  <NavLink to="/editorial-policy" onClick={onClose} className={linkClass}>
                    <FileText className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>سياسة النشر</span>
                  </NavLink>
                  <NavLink to="/privacy" onClick={onClose} className={linkClass}>
                    <ShieldCheck className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>سياسة الخصوصية</span>
                  </NavLink>
                  <NavLink to="/terms" onClick={onClose} className={linkClass}>
                    <Scale className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>شروط الاستخدام</span>
                  </NavLink>
                </div>
              )}
            </section>
          )}

          {/* المظهر */}
          <section className="space-y-2 pt-2.5 hairline-t">
            <p className="px-3.5 text-[11px] font-semibold text-ink-muted">المظهر</p>
            <ThemeSelector variant="grid" />
          </section>

          {/* حسابي */}
          <section className="space-y-1 pt-2.5 hairline-t">
            <button
              type="button"
              onClick={() => toggleGroup('account')}
              aria-expanded={openGroups.account}
              className={groupHeaderClass}
            >
              <span>حسابي</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  openGroups.account ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openGroups.account && (
              <div className="space-y-0.5 pt-0.5">
                {user ? (
                  <>
                    <div className="px-3.5 py-2 mb-1 rounded-xl bg-surface-subtle/70 flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-full bg-surface hairline inline-flex items-center justify-center overflow-hidden text-xs font-bold text-ink shrink-0">
                        {profile?.avatar_url ? (
                          <img
                            src={profile.avatar_url}
                            alt={profile.full_name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (profile?.full_name || 'ع').slice(0, 1)
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">
                          {profile?.full_name || 'عضو المساحة'}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate">{roleLabel(role)}</p>
                      </div>
                    </div>
                    {showButton('library') && (
                      <NavLink to="/library" onClick={onClose} className={linkClass}>
                        <Bookmark className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                        <span>مكتبتي</span>
                      </NavLink>
                    )}
                    <NavLink to="/notifications" onClick={onClose} className={linkClass}>
                      <Bell className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span className="flex-1">الإشعارات</span>
                      {unreadNotifications > 0 && (
                        <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-full bg-accent/15 text-accent">
                          {unreadNotifications > 99 ? '99+' : unreadNotifications}
                        </span>
                      )}
                    </NavLink>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="ios-tap w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                      <span>تسجيل الخروج</span>
                    </button>
                  </>
                ) : (
                  <NavLink to="/auth" onClick={onClose} className={linkClass}>
                    <LogIn className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                    <span>تسجيل الدخول</span>
                  </NavLink>
                )}
              </div>
            )}
          </section>

          {/* لوحة الإدارة (تظهر للمؤسس والمسؤولين المخوّلين فقط) */}
          {isStaff && (
            <section className="pt-2.5 hairline-t space-y-0.5">
              <p className="px-3.5 text-[11px] font-semibold text-ink-muted mb-1">
                الإدارة
              </p>
              <NavLink to="/admin" onClick={onClose} className={linkClass}>
                <LayoutDashboard className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} />
                <span>لوحة الإدارة</span>
              </NavLink>
            </section>
          )}
        </nav>
      </aside>
    </div>
  );
}

interface TopBarProps {
  menuOpen: boolean;
  onOpenMenu: () => void;
}

export function DesktopTopBar({ menuOpen, onOpenMenu }: TopBarProps) {
  const { user, profile, role, unreadNotifications } = useAuth();
  const { settings } = useSiteSettings();
  const { showButton } = useSiteControl();
  const isStaff = Boolean(user && canAccessAdmin(role));

  return (
    <header
      aria-label="الشريط العلوي"
      className="hidden lg:block sticky top-0 z-30 h-16 glass-surface hairline-b"
    >
      <div className="h-full max-w-7xl mx-auto px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="فتح القائمة الجانبية"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className="ios-tap h-10 px-3 rounded-xl bg-surface/75 hairline inline-flex items-center gap-2 text-xs font-semibold text-ink hover:bg-surface transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" strokeWidth={2} />
            <span>القائمة</span>
          </button>

          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <BrandSymbol sizeClass="w-7 h-7" />
            <span>{settings.general.site_name || 'المساحة'}</span>
            <span className="text-[11px] font-medium text-ink-muted hidden 2xl:inline">
              {settings.general.site_name_en || 'ALMASAHA'}
            </span>
          </Link>
        </div>

        <nav aria-label="أقسام المجلة" className="hidden xl:flex items-center gap-1 shrink-0">
          {[
            { id: 'categories' as const, to: '/categories', label: 'الأقسام' },
            { id: 'poetry' as const, to: '/poetry', label: 'الشعر' },
            { id: 'poets' as const, to: '/poets', label: 'الشعراء' },
            { id: 'figures' as const, to: '/figures', label: 'الشخصيات' },
            { id: 'videos' as const, to: '/videos', label: 'المرئيات' },
          ]
            .filter((item) => showButton(item.id))
            .map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'text-accent bg-accent-soft'
                      : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle/60'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
        </nav>

        {showButton('search') && (
          <Link
            to="/search"
            className="ios-tap h-9 w-56 xl:w-64 px-3.5 rounded-full bg-surface/75 hairline inline-flex items-center gap-2 text-xs text-ink-muted hover:text-ink hover:bg-surface transition-colors shrink-0"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="truncate">ابحث في المساحة...</span>
          </Link>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {isStaff && (
            <Link
              to="/admin"
              aria-label="لوحة الإدارة"
              title="لوحة الإدارة"
              className="ios-tap h-9 px-3 rounded-full bg-accent text-white hover:bg-accent-hover inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
              <span>لوحة الإدارة</span>
            </Link>
          )}

          <AppearancePanel variant="desktop" />

          {user && (
            <Link
              to="/notifications"
              aria-label="الإشعارات"
              title="الإشعارات"
              className="ios-tap relative w-9 h-9 rounded-full bg-surface/75 hairline inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-white font-mono tabular-nums text-[10px] font-semibold inline-flex items-center justify-center">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </Link>
          )}

          <Link
            to={user ? '/profile' : '/auth'}
            aria-label={user ? 'الملف الشخصي' : 'تسجيل الدخول'}
            className="ios-tap h-9 pl-3 pr-1.5 rounded-full bg-surface/75 hairline inline-flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface transition-colors whitespace-nowrap"
          >
            <span className="w-6 h-6 rounded-full bg-surface-subtle inline-flex items-center justify-center overflow-hidden text-[11px] font-semibold text-ink shrink-0">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : user ? (
                (profile?.full_name || 'ع').slice(0, 1)
              ) : (
                <User className="w-3.5 h-3.5 text-ink-secondary" />
              )}
            </span>
            <span className="max-w-[120px] truncate">
              {user ? profile?.full_name || 'حسابي' : 'تسجيل الدخول'}
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}

export function MobileTopBar({ menuOpen, onOpenMenu }: TopBarProps) {
  const { user, profile, role, unreadNotifications } = useAuth();
  const { settings } = useSiteSettings();
  const { showButton } = useSiteControl();
  const isStaff = Boolean(user && canAccessAdmin(role));

  return (
    <header className="lg:hidden sticky top-0 z-30 h-14 glass-surface hairline-b">
      <div className="h-full px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="فتح القائمة الجانبية"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className="ios-tap w-10 h-10 rounded-xl bg-surface/75 hairline inline-flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" strokeWidth={2} />
          </button>

          <Link
            to="/"
            className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <BrandSymbol sizeClass="w-6 h-6" />
            <span>{settings.general.site_name || 'المساحة'}</span>
          </Link>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isStaff && (
            <Link
              to="/admin"
              aria-label="لوحة الإدارة"
              title="لوحة الإدارة"
              className="ios-tap h-9 px-2.5 sm:px-3 rounded-full bg-accent text-white hover:bg-accent-hover inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" strokeWidth={2.1} />
              <span className="hidden sm:inline">لوحة الإدارة</span>
            </Link>
          )}

          {showButton('search') && (
            <Link
              to="/search"
              aria-label="البحث"
              title="البحث"
              className="ios-tap w-9 h-9 rounded-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            >
              <Search className="w-[17px] h-[17px]" />
            </Link>
          )}

          <AppearancePanel variant="mobile" />

          {user && (
            <Link
              to="/notifications"
              aria-label="الإشعارات"
              className="ios-tap relative w-9 h-9 rounded-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-subtle"
            >
              <Bell className="w-[17px] h-[17px]" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -left-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-accent text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums leading-none">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </Link>
          )}

          <Link
            to={user ? '/profile' : '/auth'}
            aria-label="الحساب"
            className="ios-tap w-8 h-8 rounded-full bg-surface-subtle hairline inline-flex items-center justify-center overflow-hidden text-xs font-semibold text-ink shrink-0"
          >
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.full_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : user ? (
              (profile?.full_name || 'ع').slice(0, 1)
            ) : (
              <User className="w-3.5 h-3.5 text-ink-secondary" />
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  const { user, role } = useAuth();
  const isStaff = Boolean(user && canAccessAdmin(role));

  const items = [
    { to: '/', label: 'الرئيسية', icon: Home, end: true },
    { to: '/poetry', label: 'الشعر', icon: Feather, end: false },
    { to: '/search', label: 'البحث', icon: Search, end: false },
    { to: user ? '/profile' : '/auth', label: 'حسابي', icon: User, end: false },
    ...(isStaff ? [{ to: '/admin', label: 'الإدارة', icon: LayoutDashboard, end: false }] : []),
  ];

  const gridColsClass = items.length === 5 ? 'grid-cols-5' : 'grid-cols-4';

  return (
    <nav
      aria-label="التنقل السفلي"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 glass-strong hairline-t pb-safe"
    >
      <div className={`grid ${gridColsClass} h-16 items-center px-2`}>
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `ios-tap group flex flex-col items-center justify-center gap-0.5 min-h-[46px] rounded-2xl text-[10.5px] font-medium transition-all duration-200 ${
                isActive ? 'text-accent font-semibold' : 'text-ink-muted hover:text-ink'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`inline-flex items-center justify-center w-10 h-7 rounded-full transition-all duration-200 ${
                    isActive ? 'bg-accent-soft text-accent' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" strokeWidth={isActive ? 2.2 : 1.75} />
                </span>
                <span className="leading-none">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
