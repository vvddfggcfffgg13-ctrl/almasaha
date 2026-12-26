import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAuthors } from '../services/contentService';
import { updateDocumentSeo } from '../lib/utils';
import type { Author } from '../types/database';

export function StaticPage({
  page,
}: {
  page: 'about' | 'editorial-board' | 'contact' | 'privacy' | 'terms' | 'editorial-policy';
}) {
  const [board, setBoard] = useState<Author[]>([]);

  useEffect(() => {
    if (page === 'editorial-board') {
      fetchAuthors({ editorialBoardOnly: true }).then(setBoard);
    }
    const titles: Record<typeof page, string> = {
      about: 'من نحن | المساحة',
      'editorial-board': 'هيئة التحرير | المساحة',
      contact: 'اتصل بنا | المساحة',
      privacy: 'سياسة الخصوصية | المساحة',
      terms: 'شروط الاستخدام | المساحة',
      'editorial-policy': 'سياسة النشر | المساحة',
    };
    updateDocumentSeo(titles[page]);
  }, [page]);

  if (page === 'editorial-board') {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
        <header className="space-y-3 pb-8 hairline-b">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">هيئة التحرير</h1>
          <p className="text-base text-ink-secondary">
            الفريق التحريري المسؤول عن مراجعة المواد وصون هوية المساحة الفكرية والجمالية.
          </p>
        </header>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {board.map((m) => (
            <Link key={m.id} to={`/author/${m.slug}`} className="p-6 rounded-xl bg-surface hairline space-y-3 hover:border-[var(--border-strong)]">
              <div className="w-14 h-14 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-2xl text-ink">
                {m.display_name.slice(0, 1)}
              </div>
              <div>
                <h2 className="font-semibold text-lg text-ink">{m.display_name}</h2>
                <p className="text-xs text-accent">{m.title}</p>
              </div>
              <p className="text-sm text-ink-secondary leading-relaxed">{m.bio}</p>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  const contentMap = {
    about: {
      title: 'من نحن',
      subtitle: 'عراقية المنشأ · عربية الأفق · عالمية الاهتمامات',
      sections: [
        {
          h: 'رؤية المساحة',
          p: '«المساحة» مجلة ثقافية وفكرية وأدبية معاصرة مستقلة، أسسها وطورها مصطفى ناظم. تسعى إلى تقديم فضاء قرائي هادئ ورصين يُعنى بالإنسان والأفكار والفنون والأدب والشعر بعيداً عن ضجيج الأخبار العاجلة والمحتوى السريع.',
        },
        {
          h: 'الهوية التحريرية',
          p: 'تنطلق المساحة من جذور ثقافية عراقية أصيلة، وتمتد بأفق عربي منفتح على التحولات المعرفية والإنسانية في العالم. نؤمن بأن الجودة في الكتابة والدقة في التحرير وجمال التصميم عناصر متكاملة لصناعة الوعي.',
        },
        {
          h: 'استقلالية المنصة',
          p: 'المساحة مشروع ثقافي مستقل يُدار بشفافية، ويدعو الكتّاب والشعراء والباحثين والمبدعين إلى المساهمة عبر بوابة الانضمام الرسمية.',
        },
      ],
    },
    contact: {
      title: 'اتصل بنا',
      subtitle: 'للتواصل التحريري، الشراكات الثقافية، والاستفسارات العامة',
      sections: [
        {
          h: 'المراسلات التحريرية',
          p: 'يمكنكم التواصل مع إدارة التحرير أو تقديم مقترحات الملفات الثقافية والحوارات عبر البريد الرسمي للمجلة بعد ضبطه من إعدادات الموقع في لوحة الإدارة.',
        },
        {
          h: 'المساهمة بالكتابة',
          p: 'إذا كنت كاتباً أو شاعراً أو باحثاً وترغب في نشر أعمالك في المساحة، يُرجى استخدام صفحة «انضم إلى كتّاب المساحة» لإرسال نبذة ونماذج من كتاباتك مباشرة إلى هيئة التحرير.',
        },
      ],
    },
    'editorial-policy': {
      title: 'سياسة النشر',
      subtitle: 'المعايير المهنية والأخلاقية المعتمدة في تحرير ونشر المواد',
      sections: [
        {
          h: 'الأصالة والتوثيق',
          p: 'يشترط أن تكون جميع المواد المرسلة أصيلة، مكتوبة بلغة عربية سليمة، وموثقة المصادر عند الاستشهاد بدراسات أو أرقام أو حوارات.',
        },
        {
          h: 'آلية المراجعة والاعتماد',
          p: 'لا يُنشر أي مقال مرسل من الكتّاب المساهمين مباشرة قبل مروره بالمراجعة التحريرية واعتماده من المحرر المخوّل أو رئيس التحرير أو المؤسس.',
        },
        {
          h: 'التعددية واحترام القارئ',
          p: 'ترحب المساحة باختلاف الآراء الفكرية والجمالية ضمن إطار الحوار الرصين الذي يحترم كرامة الإنسان ويرفض خطاب الكراهية أو التشهير.',
        },
      ],
    },
    privacy: {
      title: 'سياسة الخصوصية',
      subtitle: 'كيف نحمي بيانات القراء والأعضاء',
      sections: [
        {
          h: 'جمع البيانات واستخدامها',
          p: 'تقتصر البيانات المحفوظة على ما يختاره المستخدم لتشغيل حسابه ومكتبته الخاصة والإشعارات والنشرة البريدية، وتُخزَّن عبر Supabase وفق سياسات عزل صفوف البيانات (RLS).',
        },
        {
          h: 'خصوصية المكتبة والتفضيلات',
          p: 'قوائم القراءة والمقالات المحفوظة والإشعارات خاصة تماماً بصاحب الحساب ولا يمكن لأي عضو آخر الاطلاع عليها.',
        },
      ],
    },
    terms: {
      title: 'شروط الاستخدام',
      subtitle: 'قواعد استخدام منصة المساحة والتفاعل فيها',
      sections: [
        {
          h: 'حقوق النشر',
          p: 'جميع الحقوق محفوظة لمجلة المساحة وكتّابها © 2026. يجوز الاقتباس المعقول مع ذكر المصدر والرابط الأصلي بوضوح.',
        },
        {
          h: 'آداب النقاش والتعليقات',
          p: 'التعليقات متاحة للأعضاء المسجلين فقط. تحتفظ هيئة التحرير بحق إخفاء أو حذف التعليقات المسيئة أو المكررة أو المزعجة وتقييد الحسابات المخالفة.',
        },
      ],
    },
  }[page];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      <header className="space-y-3 pb-8 hairline-b">
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">{contentMap.title}</h1>
        <p className="text-base text-ink-secondary">{contentMap.subtitle}</p>
      </header>
      <div className="space-y-8">
        {contentMap.sections.map((s) => (
          <section key={s.h} className="space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">{s.h}</h2>
            <p className="text-[16px] text-ink-secondary leading-[1.9]">{s.p}</p>
          </section>
        ))}
      </div>
    </div>
  );
}

export function NotFoundPage() {
  useEffect(() => {
    updateDocumentSeo('الصفحة غير موجودة | المساحة');
  }, []);

  return (
    <div className="max-w-2xl mx-auto px-4 py-24 text-center space-y-5 animate-soft-enter">
      <p className="font-display text-7xl text-ink-muted/40 tabular-nums">404</p>
      <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">الصفحة غير موجودة</h1>
      <p className="text-sm text-ink-secondary leading-relaxed">
        يبدو أن الرابط الذي تبحث عنه قد انتقل أو لم يعد متاحاً.
      </p>
      <Link
        to="/"
        className="inline-flex px-6 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white dark:text-[#0E0F12] text-sm font-medium"
      >
        العودة إلى الصفحة الرئيسية
      </Link>
    </div>
  );
}
