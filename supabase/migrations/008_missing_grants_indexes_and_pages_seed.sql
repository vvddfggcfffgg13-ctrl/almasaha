-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 008: استكمال الصلاحيات الدقيقة، الفهارس الناقصة، وإعدادات الصفحات الرسمية
-- طبيعة الملف: إضافية وتراكمية وغير مدمرة بالكامل (تُنفَّذ بعد الهجرات 001 إلى 007)
-- ملاحظة: لا ينشئ أي جدول جديد، ولا يحذف أي بيانات، ولا يعدّل الهجرات السابقة.
-- تحذير: راجع الملف جيداً قبل تنفيذه يدوياً في Supabase SQL Editor.
-- ============================================================================

-- ============================================================================
-- 1) تشديد صلاحيات تنفيذ الدوال (EXECUTE) وفق مبدأ أقل صلاحية ممكنة
-- يعالج غياب REVOKE EXECUTE الصريح عن دوال الإدارة في الهجرتين 002 و 007.
-- ============================================================================

do $$ begin
  if to_regprocedure('public.bootstrap_first_founder()') is not null then
    revoke execute on function public.bootstrap_first_founder() from public, anon;
    grant execute on function public.bootstrap_first_founder() to authenticated;
  end if;

  if to_regprocedure('public.has_founder_account()') is not null then
    grant execute on function public.has_founder_account() to anon, authenticated;
  end if;

  if to_regprocedure('public.lookup_profile_by_email(text)') is not null then
    revoke execute on function public.lookup_profile_by_email(text) from public, anon;
    grant execute on function public.lookup_profile_by_email(text) to authenticated;
  end if;

  if to_regprocedure('public.grant_writer_from_submission(uuid,boolean)') is not null then
    revoke execute on function public.grant_writer_from_submission(uuid, boolean) from public, anon;
    grant execute on function public.grant_writer_from_submission(uuid, boolean) to authenticated;
  end if;

  if to_regprocedure('public.subscribe_newsletter_safe(text)') is not null then
    grant execute on function public.subscribe_newsletter_safe(text) to anon, authenticated;
  end if;

  if to_regprocedure('public.record_article_view(uuid)') is not null then
    grant execute on function public.record_article_view(uuid) to anon, authenticated;
  end if;
end $$;

-- ============================================================================
-- 2) صلاحيات الجداول الصريحة (لا تتجاوز سياسات RLS — بل تكملها في المشاريع المقيدة)
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- طلبات الانضمام: الإدراج للجميع (مقيّد بسياسة RLS + trg_submission_guard)، والقراءة/الإدارة للمصادَقين وفق RLS
grant insert on public.submissions to anon, authenticated;
grant select, update, delete on public.submissions to authenticated;

-- المراجعات التحريرية وسجل التدقيق: للمصادَقين فقط وضمن حدود سياسات RLS
grant select, insert on public.editorial_reviews to authenticated;
grant select, insert on public.audit_logs to authenticated;

-- النشرة البريدية: القراءة والإدارة للمسؤولين فقط وفق RLS (الاشتراك العام عبر RPC subscribe_newsletter_safe)
grant select, update, delete on public.newsletter_subscribers to authenticated;

-- مشاهدات المقالات: القراءة للمسؤولين فقط عبر RLS مع الإبقاء على منع INSERT/UPDATE/DELETE المباشر
revoke insert, update, delete on public.article_views from anon, authenticated;
grant select on public.article_views to authenticated;

-- ============================================================================
-- 3) فهارس أداء وسلامة ناقصة (دون التأثير على البيانات القائمة)
-- ============================================================================

-- تسريع فحص عدم تكرار المشاهدة خلال ساعة في record_article_view (الهجرة 007)
create index if not exists idx_article_views_article_viewer_recent
  on public.article_views (article_id, viewer_id, viewed_at desc);

-- تسريع جلب تاريخ المراجعات التحريرية داخل ArticleEditor
create index if not exists idx_editorial_reviews_article_created
  on public.editorial_reviews (article_id, created_at desc);

-- فهرس فريد غير حساس لحالة الأحرف للنشرة البريدية (يُنشأ فقط إذا لم توجد تكرارات قديمة)
do $$
declare
  dup_count integer;
begin
  select count(*) into dup_count
  from (
    select lower(email)
    from public.newsletter_subscribers
    group by lower(email)
    having count(*) > 1
  ) d;

  if dup_count = 0 then
    create unique index if not exists idx_newsletter_subscribers_email_lower
      on public.newsletter_subscribers (lower(email));
  else
    raise notice 'تم تخطي إنشاء الفهرس الفريد idx_newsletter_subscribers_email_lower لوجود % بريد مكرر باختلاف حالة الأحرف.', dup_count;
  end if;
end $$;

-- ============================================================================
-- 4) تأسيس مفتاح 'pages' الناقص في public.site_settings
-- مطابق تماماً للنصوص الافتراضية في src/services/contentService.ts
-- لا يستبدل أي إعدادات سبق حفظها من لوحة الإدارة (on conflict do nothing).
-- ============================================================================

insert into public.site_settings (key, value) values
  ('pages', jsonb_build_object(
    'about_intro',
      '«المساحة» مجلة ثقافية وفكرية وأدبية رقمية مستقلة، تُعنى بالكتابة الرصينة والتحليل الهادئ والحوار المفتوح ونشر الآراء والمقالات والدراسات والقصائد بعيداً عن ضجيج الأخبار العاجلة.',
    'about_mission',
      'نسعى إلى تقديم فضاء قرائي عربي يحترم وعي القارئ وجمال اللغة، ويهتم بالإنسان والأفكار والفنون والأدب والشعر والنقد والبحوث والمجتمع من منظور منفتح ومتوازن.',
    'about_vision',
      'أن تكون المساحة نقطة لقاء دائمة للقرّاء والكتّاب والباحثين والمبدعين، ومنصة تحترم التعددية الفكرية وجودة التحرير ودقة التوثيق.',
    'contact_note',
      'يسعدنا تلقي مراسلاتكم واستفساراتكم ومقترحاتكم التحريرية وملاحظاتكم عبر البريد الإلكتروني الرسمي للمجلة.',
    'contact_inquiries',
      'للاستفسارات العامة حول المجلة أو الشراكات الثقافية أو طلبات النشر والمشاركات الإعلامية، راسلنا مباشرة مع ذكر موضوع الاستفسار بوضوح.',
    'contact_suggestions',
      'نرحّب بأفكار الملفات الثقافية، والموضوعات المقترحة، والحوارات، والمبادرات المعرفية التي تثري تجربة القرّاء.',
    'contact_complaints',
      'إذا واجهت مشكلة تقنية، أو لاحظت خطأً تحريرياً، أو كانت لديك شكوى حول مادة منشورة أو تعليق، أرسل التفاصيل والرابط وسنراجعها بجدية وحيادية.',
    'privacy_content',
      E'## البيانات التي نجمعها عند استخدام الحساب\nعند إنشاء حساب في مجلة المساحة، تُحفظ البيانات الأساسية اللازمة لتشغيل حسابك فقط مثل الاسم والبريد الإلكتروني والصورة الشخصية الاختيارية وتفضيلات القراءة، وتُدار عبر بنية Supabase المحمية بسياسات عزل البيانات (RLS).\n\n## المراسلات والتواصل الرسمي\nالرسائل المرسلة إلى البريد الرسمي للمجلة تُستخدم حصراً للرد على استفساراتكم ومقترحاتكم وشكاواكم، ولا تتم مشاركتها مع أي طرف ثالث أو استخدامها لأغراض تسويقية دون إذنكم.\n\n## التعليقات والمكتبة الخاصة\nقوائم القراءة والمقالات المحفوظة والإشعارات خاصة تماماً بصاحب الحساب ولا يمكن لأي مستخدم آخر الاطلاع عليها. أما التعليقات المنشورة على المقالات فتكون ظاهرة للقراء وفق ضوابط النقاش المعتمدة.\n\n## النشرة البريدية\nيُستخدم البريد الإلكتروني المسجّل في النشرة البريدية لإرسال إصدارات ومختارات المجلة فقط، ويمكن طلب إلغاء الاشتراك في أي وقت.\n\n## التواصل بشأن الخصوصية\nلأي استفسار أو طلب يتعلق ببياناتك الشخصية، يمكنك مراسلتنا مباشرة عبر البريد الرسمي للمجلة.',
    'terms_content',
      E'## قبول الشروط\nباستخدامك موقع مجلة المساحة | ALMASAHA، فإنك توافق على الالتزام بهذه الشروط والأحكام وبسياسات النشر المعتمدة في المنصة.\n\n## المحتوى المنشور وحقوق الملكية\nجميع المقالات والدراسات والقصائد والمواد المرئية والصوتية المنشورة في المساحة محمية بحقوق الملكية الفكرية لأصحابها وللمجلة. يجوز الاقتباس المعقول منها لأغراض القراءة أو البحث بشرط ذكر اسم الكاتب والمصدر ووضع رابط واضح للمادة الأصلية.\n\n## مسؤولية الكتّاب والآراء المنشورة\nتعبّر الآراء والتحليلات المنشورة عن وجهات نظر كتّابها ولا تعبّر بالضرورة عن رأي هيئة التحرير. تلتزم المساحة بالتعددية الفكرية واحترام حق الاختلاف ضمن أطر النقد المسؤول.\n\n## الحسابات وآداب التعليقات\nتقتصر المشاركة في التعليقات على الأعضاء المسجلين. يُمنع نشر خطاب الكراهية أو التشهير أو الإهانات الشخصية أو الرسائل المزعجة والمحتوى المخالف. تحتفظ إدارة التحرير بحق إخفاء أو حذف التعليقات المخالفة وتقييد أو حظر الحسابات عند الحاجة.\n\n## تعديل الشروط\nتحتفظ المجلة بحق تحديث هذه الشروط عند الحاجة لتواكب تطوير المنصة، وتُعدّ النسخة المنشورة هنا هي النسخة المعتمدة.',
    'editorial_policy_content',
      E'## الأصالة والدقة\nنرحّب بالمواد الأصيلة المكتوبة بلغة عربية سليمة، مع الالتزام بالتوثيق الواضح عند الاستشهاد بدراسات أو مراجع أو اقتباسات.\n\n## المراجعة التحريرية\nتخضع المواد المقدّمة من الكتّاب المساهمين للمراجعة التحريرية قبل النشر لضمان الجودة والوضوح واتساق الهوية التحريرية.\n\n## الاحترام والتعددية\nتحترم المساحة تنوّع الرؤى الفكرية والجمالية وتنحاز للحوار الهادئ البعيد عن الشخصنة والإساءة.'
  ))
on conflict (key) do nothing;

-- تحديث ذاكرة المخطط في PostgREST
notify pgrst, 'reload schema';
