import { Link } from 'react-router-dom';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';

export function SiteFooter() {
  const { preference, setPreference } = useTheme();

  return (
    <footer className="hairline-t bg-surface mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 hairline-b">
          <div className="lg:col-span-5 space-y-4">
            <Link to="/" className="font-display text-3xl font-bold text-ink inline-block">
              المساحة
            </Link>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-md">
              مجلة ثقافية فكرية معاصرة مستقلة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات. تُعنى بالإنسان والفكر والأدب والفنون والمعرفة خارج ضجيج الأخبار السريعة.
            </p>
            <p className="text-xs text-ink-muted">
              المؤسس والمطور: مصطفى ناظم
            </p>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink-muted">الأقسام</h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li><Link to="/category/literature" className="hover:text-ink transition-colors">الأدب</Link></li>
              <li><Link to="/poetry" className="hover:text-ink transition-colors">الشعر</Link></li>
              <li><Link to="/category/philosophy" className="hover:text-ink transition-colors">الفكر والفلسفة</Link></li>
              <li><Link to="/category/cinema" className="hover:text-ink transition-colors">السينما والمسرح</Link></li>
              <li><Link to="/podcasts" className="hover:text-ink transition-colors">البودكاست</Link></li>
              <li><Link to="/videos" className="hover:text-ink transition-colors">المرئيات</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink-muted">عن المجلة</h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li><Link to="/about" className="hover:text-ink transition-colors">من نحن</Link></li>
              <li><Link to="/editorial-board" className="hover:text-ink transition-colors">هيئة التحرير</Link></li>
              <li><Link to="/authors" className="hover:text-ink transition-colors">كتّاب المساحة</Link></li>
              <li><Link to="/join" className="hover:text-ink transition-colors">انضم إلى الكتّاب</Link></li>
              <li><Link to="/contact" className="hover:text-ink transition-colors">اتصل بنا</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-medium text-ink-muted">السياسات والمظهر</h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary mb-5">
              <li><Link to="/editorial-policy" className="hover:text-ink transition-colors">سياسة النشر</Link></li>
              <li><Link to="/privacy" className="hover:text-ink transition-colors">سياسة الخصوصية</Link></li>
              <li><Link to="/terms" className="hover:text-ink transition-colors">شروط الاستخدام</Link></li>
            </ul>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-subtle">
              {([
                { id: 'light', label: 'فاتح', icon: Sun },
                { id: 'dark', label: 'داكن', icon: Moon },
                { id: 'system', label: 'النظام', icon: Monitor },
              ] as const).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreference(id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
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

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-muted">
          <p>© 2026 المساحة — جميع الحقوق محفوظة.</p>
          <p>عراقية المنشأ · عربية الأفق · عالمية الاهتمامات</p>
        </div>
      </div>
    </footer>
  );
}
