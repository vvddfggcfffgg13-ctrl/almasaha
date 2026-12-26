# المساحة | ALMASAHA

**مجلة ثقافية وفكرية وأدبية معاصرة** — عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.

- **المؤسس والمطور:** مصطفى ناظم
- **الحقوق:** © 2026 المساحة — جميع الحقوق محفوظة.

## التقنيات المستخدمة
- **React 19 + TypeScript + Vite**
- **Tailwind CSS v4** (تصميم تحريري معاصر، دعم كامل للغة العربية `RTL`، الوضعان الفاتح والداكن مع احترام إعدادات النظام)
- **Supabase** (النظام الخلفي الوحيد: Auth، PostgreSQL، Storage، RLS، Realtime)
- جاهز للنشر على **Cloudflare Pages** (`npm run build` → `dist`)

## التشغيل المحلي

```bash
npm install
cp .env.example .env
# أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY داخل .env
npm run dev
```

## البناء للإنتاج

```bash
npm run build
```

راجع ملف [`SETUP.md`](./SETUP.md) لتفاصيل إعداد قاعدة البيانات (28 جدولاً)، سياسات الأمان (RLS)، حاويات Storage، تفعيل حساب المؤسس الأول، والربط مع Cloudflare Pages.
