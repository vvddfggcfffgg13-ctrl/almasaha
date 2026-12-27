import { Link, NavLink } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  BookOpen,
  Feather,
  Headphones,
  Home,
  Info,
  LayoutDashboard,
  LayoutGrid,
  Mail,
  PenLine,
  ScrollText,
  Search,
  User,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessAdmin, roleLabel } from '../../lib/utils';
import { ThemeSelector } from '../ui/ThemeSelector';
import { AppearancePanel } from '../ui/AppearancePanel';

export function DesktopSidebar() {
  const { user, profile, role, unreadNotifications } = useAuth();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `ios-tap flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
      isActive
        ? 'bg-accent text-white shadow-sm'
        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
    }`;

  return (
    <aside
      aria-label="الشريط الجانبي"
      className="hidden lg:flex lg:flex-col fixed top-0 right-0 bottom-0 w-64 z-30 glass-surface hairline-l p-4 overflow-y-auto no-scrollbar"
    >
      {/* Brand Masthead */}
      <Link to="/" className="px-3 pt-2 pb-6 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <img
            src="/almasaha-symbol-black.svg"
            alt="شعار مجلة المساحة"
            width={28}
            height={28}
            className="w-7 h-7 shrink-0 dark:hidden"
          />
          <img
            src="/almasaha-symbol-ivory.svg"
            alt="شعار مجلة المساحة"
            width={28}
            height={28}
            className="w-7 h-7 shrink-0 hidden dark:block"
          />
          <span className="text-2xl font-bold tracking-tight text-ink">المساحة</span>
        </span>
        <span className="text-[11px] font-medium text-ink-muted shrink-0">ALMASAHA</span>
      </Link>

      {/* Main Groups */}
      <nav className="flex-1 space-y-6">
        <div className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold text-ink-muted mb-1.5">المجلة</p>
          <NavLink to="/" end className={linkClass}>
            <Home className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>الرئيسية</span>
          </NavLink>
          <NavLink to="/categories" className={linkClass}>
            <LayoutGrid className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>الأقسام</span>
          </NavLink>
          <NavLink to="/poetry" className={linkClass}>
            <Feather className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>الشعر والقصائد</span>
          </NavLink>
          <NavLink to="/iraqi-poetry" className={linkClass}>
            <ScrollText className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>الشعر الشعبي العراقي</span>
          </NavLink>
          <NavLink to="/authors" className={linkClass}>
            <Users className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>الكتّاب</span>
          </NavLink>
          <NavLink to="/editorial-board" className={linkClass}>
            <BookOpen className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>هيئة التحرير</span>
          </NavLink>
          <NavLink to="/search" className={linkClass}>
            <Search className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>البحث</span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold text-ink-muted mb-1.5">الوسائط</p>
          <NavLink to="/podcasts" className={linkClass}>
            <Headphones className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>البودكاست</span>
          </NavLink>
          <NavLink to="/videos" className={linkClass}>
            <Video className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>المرئيات</span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold text-ink-muted mb-1.5">حسابي</p>
          {user ? (
            <>
              <NavLink to="/library" className={linkClass}>
                <Bookmark className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                <span>مكتبتي</span>
              </NavLink>
              <NavLink to="/notifications" className={linkClass}>
                <Bell className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                <span className="flex-1">الإشعارات</span>
                {unreadNotifications > 0 && (
                  <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-full bg-accent/15 text-accent">
                    {unreadNotifications}
                  </span>
                )}
              </NavLink>
              <NavLink to="/profile" className={linkClass}>
                <User className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate">{profile?.full_name || 'الملف الشخصي'}</span>
              </NavLink>
            </>
          ) : (
            <NavLink to="/auth" className={linkClass}>
              <User className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
              <span>تسجيل الدخول</span>
            </NavLink>
          )}
          <NavLink to="/join" className={linkClass}>
            <PenLine className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>انضم إلى المساحة</span>
          </NavLink>
          {canAccessAdmin(role) && (
            <NavLink to="/admin" className={linkClass}>
              <LayoutDashboard className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
              <span>
                {role === 'editor'
                  ? 'لوحة المحرر'
                  : role === 'contributor'
                  ? 'لوحة الكاتب'
                  : 'لوحة الإدارة'}
              </span>
            </NavLink>
          )}
        </div>

        <div className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold text-ink-muted mb-1.5">عن المجلة</p>
          <NavLink to="/about" className={linkClass}>
            <Info className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>من نحن</span>
          </NavLink>
          <NavLink to="/contact" className={linkClass}>
            <Mail className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
            <span>اتصل بنا</span>
          </NavLink>
        </div>
      </nav>

      {/* Bottom Theme Segmented Control & Account Role */}
      <div className="pt-5 mt-5 hairline-t space-y-3">
        {user && (
          <p className="px-2 text-[11px] text-ink-muted truncate">
            {roleLabel(role)}
          </p>
        )}
        <ThemeSelector variant="grid" />
      </div>
    </aside>
  );
}

export function DesktopTopBar() {
  const { user, profile, unreadNotifications } = useAuth();

  return (
    <header
      aria-label="الشريط العلوي"
      className="hidden lg:block sticky top-0 z-20 h-14 glass-surface hairline-b"
    >
      <div className="h-full max-w-7xl mx-auto px-8 flex items-center justify-between gap-4">
        <Link
          to="/search"
          className="ios-tap h-9 w-72 px-3.5 rounded-full bg-surface/75 hairline inline-flex items-center gap-2 text-xs text-ink-muted hover:text-ink hover:bg-surface transition-colors"
        >
          <Search className="w-4 h-4 shrink-0" />
          <span className="truncate">ابحث في المقالات، القصائد، والكتّاب...</span>
        </Link>

        <div className="flex items-center gap-2">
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

export function MobileTopBar() {
  const { user, profile, unreadNotifications } = useAuth();

  return (
    <header className="lg:hidden sticky top-0 z-30 h-14 glass-surface hairline-b">
      <div className="h-full px-3.5 flex items-center justify-between gap-2">
        <Link to="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0">
          <img
            src="/almasaha-symbol-black.svg"
            alt="شعار مجلة المساحة"
            width={24}
            height={24}
            className="w-6 h-6 shrink-0 dark:hidden"
          />
          <img
            src="/almasaha-symbol-ivory.svg"
            alt="شعار مجلة المساحة"
            width={24}
            height={24}
            className="w-6 h-6 shrink-0 hidden dark:block"
          />
          <span>المساحة</span>
        </Link>

        <div className="flex items-center gap-1 shrink-0">
          <Link
            to="/search"
            aria-label="البحث"
            title="البحث"
            className="ios-tap w-9 h-9 rounded-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          >
            <Search className="w-[17px] h-[17px]" />
          </Link>

          <AppearancePanel variant="mobile" />

          {user && (
            <Link
              to="/notifications"
              aria-label="الإشعارات"
              className="ios-tap relative w-9 h-9 rounded-full inline-flex items-center justify-center text-ink-secondary hover:bg-surface-subtle"
            >
              <Bell className="w-[17px] h-[17px]" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full bg-accent" />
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
  const isAdmin = canAccessAdmin(role);

  const items = [
    { to: '/', label: 'الرئيسية', icon: Home, end: true },
    { to: '/categories', label: 'الأقسام', icon: LayoutGrid },
    { to: '/poetry', label: 'الشعر', icon: Feather },
    { to: '/search', label: 'البحث', icon: Search },
    isAdmin
      ? { to: '/admin', label: 'الإدارة', icon: LayoutDashboard }
      : { to: user ? '/profile' : '/auth', label: 'حسابي', icon: User },
  ];

  return (
    <nav
      aria-label="التنقل السفلي"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 glass-strong hairline-t pb-safe"
    >
      <div className="grid grid-cols-5 h-16 items-center px-1">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `ios-tap flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-medium transition-colors ${
                isActive ? 'text-accent' : 'text-ink-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.25 : 1.75} />
                <span className="leading-none">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
