import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, Loader2, Search } from 'lucide-react';
import { AskAlmasahaContent } from '../components/ai/AskAlmasahaDrawer';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import { useAiStatus } from '../contexts/AiStatusContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { applyPageSeo } from '../lib/seo';

export function AskAlmasahaPage() {
  const { askAlmasahaEnabled, showAiBadge, loaded } = useAiStatus();
  const { showButton } = useSiteControl();

  useEffect(() => {
    applyPageSeo({
      title: showAiBadge ? 'اسأل المساحة | المساعد الذكي للقراء' : 'اسأل المساحة',
      description:
        'ابحث باللغة العربية عن المقالات والقصائد والكتّاب والموضوعات المنشورة فعلياً داخل مجلة المساحة واحصل على روابط مباشرة.',
      path: '/ask',
      noindex: loaded && !askAlmasahaEnabled,
    });
  }, [showAiBadge, loaded, askAlmasahaEnabled]);

  if (!loaded) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        <span>جارٍ التحميل...</span>
      </div>
    );
  }

  if (!askAlmasahaEnabled) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 animate-soft-enter">
        <div className="ios-card-lg p-7 sm:p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold text-ink">خدمة اسأل المساحة متوقفة حالياً</h1>
          <p className="text-sm text-ink-secondary leading-relaxed max-w-lg mx-auto">
            أوقفت إدارة المجلة هذه الخدمة مؤقتاً. يمكنك مواصلة استكشاف المقالات والقصائد والمواد
            المنشورة عبر البحث في الأرشيف أو تصفح أقسام المجلة.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            {showButton('search') && (
              <Link
                to="/search"
                className="ios-tap min-h-[42px] px-5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Search className="w-4 h-4" />
                <span>البحث في الأرشيف</span>
              </Link>
            )}
            {showButton('categories') && (
              <Link
                to="/categories"
                className="ios-tap min-h-[42px] px-5 rounded-full bg-surface hairline text-xs font-medium text-ink inline-flex items-center gap-1.5"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>تصفّح الأقسام</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 animate-soft-enter">
      <EditorialPageHeader
        kicker={showAiBadge ? 'المساعد الذكي للقراء' : 'البحث في أرشيف المجلة'}
        title="اسأل المساحة"
        description="ابحث باللغة العربية الطبيعية داخل المواد والقصائد المنشورة فعلياً في مجلة المساحة، دون الحاجة لتسجيل الدخول."
      />
      <div className="ios-card-lg p-5 sm:p-6 min-h-[60vh] flex flex-col">
        <AskAlmasahaContent mode="page" />
      </div>
    </div>
  );
}

export default AskAlmasahaPage;
