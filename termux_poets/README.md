# منظومة الشعر والأتمتة — مجلة المساحة (Termux)

## هيكل المجلد
- `config/.env`: إعدادات البوت والموقع المحلية (لا يُرفع ولا يُشارك).
- `config/.env.example`: قالب الإعدادات الفارغ.
- `config/sources.json`: إعدادات مصادر الجمع (يبدأ بمصدر `qafiyah.com`).
- `config/settings.json`: إعدادات الدفعة والبث الفوري والنشر التلقائي.
- `qafiyah_engine.py`: محرك الجمع والتنظيف وفحص الجودة والتصدير.
- `import_client.py`: عميل الربط المباشر مع `/api/bot/v1/*` في المجلة.
- `telegram_bot.py`: بوت تيليجرام للتحكم الكامل (`@ad56derbot`).
- `data/{raw,cleaned,exports}` / `backups/` / `logs/` / `reports/` / `temp/`.

## التشغيل داخل Termux على أندرويد
```bash
pkg update && pkg install -y python curl
cp -r termux_poets ~/termux_poets
cd ~/termux_poets
chmod 600 config/.env
```

أضف قيمتي رابط الموقع ومفتاح الربط داخل `config/.env`:
```env
SITE_API_URL=https://your-almasaha-domain
SITE_BOT_SECRET=YOUR_LONG_RANDOM_SECRET
```
وتأكد من ضبط نفس قيمة `SITE_BOT_SECRET` على خادم مجلة المساحة.

## أوامر التشغيل والاختبار
- تشغيل البوت: `python telegram_bot.py`
- إيقاف البوت: `Ctrl + C` (أو `pkill -f telegram_bot.py`)
- اختبار الاتصال بالمجلة: `python import_client.py --health`
- اختبار المصدر: `python qafiyah_engine.py --test-source qafiyah`
- فحص ملف JSON محلياً: `python qafiyah_engine.py --validate data/exports/poet.json`
- استيراد ملف محلي مباشرة: `python import_client.py --import-file data/exports/poet.json`
- عرض حالة المصادر: `python qafiyah_engine.py --sources`

## رفع JSON عبر تيليجرام
أرسل أي ملف `.json` كمرفق **Document** مباشرة إلى البوت؛ سيقوم البوت بفحصه وعرض ملخص الشاعر والقصائد والتكرارات ثم ينتظر ضغط زر **«تأكيد الاستيراد»**.

> **تنبيه أمني:** لا تشارك ملف `config/.env` ولا تنسخ `BOT_TOKEN` أو `SITE_BOT_SECRET` داخل أي ملف JSON أو كود.
