import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, Search, X, Bell, Bookmark, User, LayoutDashboard, Moon, Sun, Monitor } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme, type ThemePreference } from '../../contexts/ThemeContext';
import { canAccessAdmin } from '../../lib/utils';

const NAV_LINKS = [
  { to: '/category/culture', label: 'المقالات' },
  { to: '/poetry', label: 'الشعر' },
  { to: '/podcasts', label: 'البودكاست' },
  { to: '/videos', label: 'المرئيات' },
  { to: '/authors', label: 'الكتّاب' },
];

export function SiteHeader() {
  const { user, profile, role, unreadNotifications } = useAuth();
  const { preference, setPreference } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const cycleTheme = (next: ThemePreference) => setPreference(next);

  return (
    <>
      <header className="sticky top-0 z-40 h-16 glass-surface hairline-b">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <Link
            to="/"
            className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-ink whitespace-nowrap shrink-0 leading-none"
            onClick={() => setMenuOpen(false)}
          >
            المساحة
          </Link>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-ink-secondary"
          >
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 transition-colors border-b ${
                    isActive
                      ? 'text-ink border-accent'
                      : 'border-transparent hover:text-ink hover:border-line'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Single primary action on desktop + mobile drawer trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/search"
              aria-label="البحث"
              className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors shrink-0"
            >
              <Search className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </Link>

            {user ? (
              <Link
                to="/profile"
                className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-surface-subtle hover:bg-line rounded-lg whitespace-nowrap shrink-0 transition-colors"
              >
                <span>{profile?.full_name?.split(' ')[0] || 'حسابي'}</span>
                {unreadNotifications > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-accent">
                    ({unreadNotifications})
                  </span>
                )}
              </Link>
            ) : (
              <Link
                to="/auth"
                className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-medium text-white dark:text-[#0E0F12] bg-ink hover:opacity-90 rounded-lg whitespace-nowrap shrink-0 transition-opacity"
              >
                تسجيل الدخول
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              aria-expanded={menuOpen}
              className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-ink hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Slide-down Editorial Navigation & Member Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-30 top-16">
          <button
            type="button"
            aria-label="إغلاق الخلفية"
            className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative bg-surface hairline-b shadow-xl max-h-[calc(100vh-4rem)] overflow-y-auto animate-soft-enter">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
              <div>
                <p className="text-xs text-ink-muted mb-4">الأقسام الرئيسية</p>
                <div className="flex flex-col space-y-1">
                  <Link to="/" onClick={() => setMenuOpen(false)} className="py-2.5 text-base font-medium text-ink hover:text-accent hairline-b">
                    الرئيسية
                  </Link>
                  {NAV_LINKS.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMenuOpen(false)}
                      className="py-2.5 text-base font-medium text-ink hover:text-accent hairline-b"
                    >
                      {item.label}
                    </Link>
                  ))}
                  <Link to="/search" onClick={() => setMenuOpen(false)} className="py-2.5 text-base font-medium text-ink hover:text-accent hairline-b">
                    البحث الشامل
                  </Link>
                </div>
              </div>

              <div>
                <p className="text-xs text-ink-muted mb-4">حساب العضو</p>
                <div className="flex flex-col space-y-2">
                  {user ? (
                    <>
                      <Link to="/profile" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2.5 text-sm text-ink hover:text-accent">
                        <User className="w-4 h-4" />
                        <span>الملف الشخصي</span>
                      </Link>
                      <Link to="/library" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2.5 text-sm text-ink hover:text-accent">
                        <Bookmark className="w-4 h-4" />
                        <span>مكتبتي وقوائم القراءة</span>
                      </Link>
                      <Link to="/notifications" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2.5 text-sm text-ink hover:text-accent">
                        <Bell className="w-4 h-4" />
                        <span>الإشعارات</span>
                        {unreadNotifications > 0 && (
                          <span className="text-xs font-mono tabular-nums text-accent">
                            {unreadNotifications}
                          </span>
                        )}
                      </Link>
                      {canAccessAdmin(role) && (
                        <Link to="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2.5 text-sm font-medium text-accent">
                          <LayoutDashboard className="w-4 h-4" />
                          <span>لوحة التحرير والإدارة</span>
                        </Link>
                      )}
                    </>
                  ) : (
                    <>
                      <Link
                        to="/auth"
                        onClick={() => setMenuOpen(false)}
                        className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-lg bg-ink text-white dark:text-[#0E0F12] text-sm font-medium"
                      >
                        تسجيل الدخول / إنشاء حساب
                      </Link>
                      <Link to="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-2.5 text-sm text-ink-secondary hover:text-ink">
                        <LayoutDashboard className="w-4 h-4" />
                        <span>بوابة التحرير والإدارة</span>
                      </Link>
                    </>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs text-ink-muted mb-4">عن المساحة والمظهر</p>
                <div className="flex flex-col space-y-2 mb-6 text-sm text-ink-secondary">
                  <Link to="/join" onClick={() => setMenuOpen(false)} className="py-1.5 hover:text-ink">انضم إلى كتّاب المساحة</Link>
                  <Link to="/about" onClick={() => setMenuOpen(false)} className="py-1.5 hover:text-ink">من نحن</Link>
                  <Link to="/editorial-board" onClick={() => setMenuOpen(false)} className="py-1.5 hover:text-ink">هيئة التحرير</Link>
                  <Link to="/contact" onClick={() => setMenuOpen(false)} className="py-1.5 hover:text-ink">اتصل بنا</Link>
                </div>

                <p className="text-xs text-ink-muted mb-2.5">المظهر</p>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-subtle">
                  {([
                    { id: 'light', label: 'فاتح', icon: Sun },
                    { id: 'dark', label: 'داكن', icon: Moon },
                    { id: 'system', label: 'النظام', icon: Monitor },
                  ] as const).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => cycleTheme(id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                        preference === id
                          ? 'bg-surface text-ink shadow-sm'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
