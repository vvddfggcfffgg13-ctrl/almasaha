# دليل إعداد وتشغيل مجلة «المساحة | ALMASAHA»

هذا الدليل يشرح بدقة جميع الخطوات اليدوية المطلوبة لربط المشروع بقاعدة بيانات **Supabase**، وإعداد **Google OAuth**، وتعيين **أول حساب مؤسس ومدير أعلى** بأمان، ثم نشر المشروع على **Cloudflare Pages**.

> **ملاحظة أمنية:** لا تضع مفتاح `service_role` أو أي مفاتيح سرية داخل ملفات الواجهة أو GitHub أبداً. تستخدم الواجهة متغيرين عامين فقط: `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY`.

---

## 1. إنشاء مشروع Supabase وتنفيذ مخطط قاعدة البيانات

1. أنشئ مشروعاً جديداً في [Supabase](https://supabase.com/).
2. افتح **SQL Editor** داخل لوحة Supabase، ونفّذ الملفات بالترتيب التالي:
   1. `supabase/migrations/001_schema.sql` (ينشئ الجداول الـ 28 والأنواع والفهارس).
   2. `supabase/migrations/002_functions_triggers.sql` (ينشئ دوال التحقق من الصلاحيات وTriggers والإشعارات والتهيئة الآمنة للمؤسس).
   3. `supabase/migrations/003_rls_policies.sql` (يفعّل RLS على جميع الجداول الـ 28 ويطبّق سياسات الأمان).
   4. `supabase/migrations/004_storage.sql` (ينشئ حاويات التخزين الـ 7 مع حدود الحجم والصيغ وسياسات الرفع والحذف).
   5. `supabase/migrations/005_rls_storage_fixes.sql` (تصحيح غير تدميري لسياسات RLS وStorage لرفع الصور الشخصية وإعادة تحميل مخطط PostgREST — لا ينشئ جداول ولا يحذف بيانات).
   6. *(اختياري)* `supabase/seed.sql` (يضيف الأقسام الأولية وإعدادات المجلة الأساسية — يمكن تعديلها أو حذفها لاحقاً من لوحة الإدارة).

---

## 2. تفعيل المصادقة وإعداد Google OAuth (اختياري)

1. في لوحة Supabase انتقل إلى **Authentication → Providers**:
   - تأكد من تفعيل **Email**.
   - لتفعيل تأكيد البريد الإلكتروني، اضبط **Confirm email** من **Authentication → Providers → Email**.
2. لتفعيل الدخول عبر Google:
   - أنشئ OAuth Client ID في Google Cloud Console.
   - أضف رابط إعادة التوجيه الموضح داخل صفحة Google Provider في Supabase (`https://<PROJECT_REF>.supabase.co/auth/v1/callback`).
   - فعّل مزود **Google** وأدخل `Client ID` و `Client Secret`.
3. في **Authentication → URL Configuration**:
   - ضع `Site URL` على نطاق موقعك الفعلي (مثل `https://almasaha.pages.dev`).
   - أضف في **Redirect URLs**:
     - `https://almasaha.pages.dev/**`
     - `http://localhost:3000/**`

---

## 3. إعداد متغيرات البيئة محلياً

انسخ `.env.example` إلى `.env` وأضف القيم من **Project Settings → API**:

```env
VITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
VITE_SITE_URL="https://your-domain.com"
```

---

## 4. تعيين حساب المؤسس والمدير الأعلى (مصطفى ناظم) بأمان

ممنوع ترقية أي مستخدم لنفسه عبر الواجهة أو `localStorage`. يوفر المشروع آلية آمنة تُقفل تلقائياً بعد أول تفعيل:

### الطريقة الأولى (عبر الواجهة):
1. سجّل حساباً جديداً بالبريد الإلكتروني من صفحة «تسجيل الدخول».
2. بعد تسجيل الدخول افتح `/admin`.
3. إذا لم يكن هناك مؤسس معيّن بعد، ستظهر لك بطاقة **تفعيل حساب المؤسس الأول** التي تستدعي دالة `public.bootstrap_first_founder()` داخل PostgreSQL.
4. بمجرد التفعيل، يُسجَّل الحدث في `audit_logs` وتُقفل الدالة نهائياً.

### الطريقة الثانية (يدوياً من SQL Editor):
```sql
insert into public.user_roles (user_id, role)
select id, 'founder'::public.app_role
from auth.users
where email = 'founder@yourdomain.com'
on conflict (user_id) do update set role = 'founder';
```

---

## 5. النشر على Cloudflare Pages

1. ارفع المشروع إلى مستودع GitHub (تأكد أن `.env` ضمن `.gitignore`).
2. في لوحة **Cloudflare Pages** اختر **Create a project → Connect to Git**.
3. اضبط إعدادات البناء:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. أضف متغيرات البيئة في **Settings → Environment variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_SITE_URL`
5. يوجد ملف `public/_redirects` داخل المشروع لضمان عمل جميع المسارات المباشرة وتحديث الصفحات في تطبيق SPA دون خطأ 404.

---

## 6. ملاحظة حول البيانات المعروضة قبل الربط

لا تستخدم الواجهة أي بيانات تجريبية أو وهمية بدلاً من قاعدة البيانات الحقيقية. قبل ضبط `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY` أو عندما تكون الجداول فارغة، تعرض الصفحات حالات فارغة نظيفة ورسائل إرشادية واضحة، وتعتمد تلقائياً على بيانات Supabase الحقيقية فور الربط.

