#!/usr/bin/env python3
"""
ALMASAHA — Telegram Control Bot (@ad56derbot) for Termux / Android

Security & Reliability:
- Strictly restricted to `ALLOWED_USER_ID` (from `config/.env`).
- Every unauthorized attempt is rejected and recorded in `logs/security.log`.
- Zero hardcoded tokens or secrets — reads strictly from `config/.env`.
- Uses `curl` (array args, no shell=True) for Telegram Bot API stability on Termux
  with `urllib` fallback, timeouts, retries, and secret redaction.
- Prevents duplicate update execution (`data/raw/bot_state.json`) and concurrent
  conflicting collection runs.
- Primary import workflow: developer sends a `.json` Document directly to the bot,
  which downloads it to `temp/`, validates format & duplicates, shows a confirmation
  summary, and imports to ALMASAHA ONLY after explicit confirmation.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from import_client import AlmasahaImportClient, load_env_file, redact
from qafiyah_engine import (
    BASE_DIR,
    DATA_DIR,
    EXPORTS_DIR,
    LOGS_DIR,
    RAW_DIR,
    REPORTS_DIR,
    TEMP_DIR,
    SourceManager,
    build_adapter,
    build_almasaha_collection,
    ensure_directories,
    load_settings,
    run_collection_job,
    save_export_and_report,
    save_settings,
    slugify_ar_en,
    validate_collection_file,
)

STATE_FILE = RAW_DIR / "bot_state.json"
MAX_DOC_BYTES = 10 * 1024 * 1024

ERAS = [
    "العصر الجاهلي", "العصر الأموي", "العصر العباسي",
    "العصر الأندلسي", "العصر الحديث", "العصر المعاصر", "الشعر الشعبي العراقي",
]
SCHOOLS = [
    "الشعر العمودي", "الشعر الحر", "شعر التفعيلة",
    "الشعر الشعبي", "النثر الشعري", "أخرى",
]


def log_line(filename: str, message: str, level: str = "INFO") -> None:
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        with (LOGS_DIR / filename).open("a", encoding="utf-8") as fh:
            fh.write(f"[{ts}] [{level}] {redact(message)}\n")
    except OSError:
        pass


def load_bot_state() -> Dict[str, Any]:
    ensure_directories()
    if not STATE_FILE.exists():
        return {"last_update_id": 0, "history": []}
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("last_update_id", 0)
            data.setdefault("history", [])
            return data
    except Exception:
        pass
    return {"last_update_id": 0, "history": []}


def save_bot_state(state: Dict[str, Any]) -> None:
    ensure_directories()
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


def record_history(state: Dict[str, Any], text: str) -> None:
    ts = datetime.now().strftime("%Y-%m-%d %H:%M")
    hist = state.setdefault("history", [])
    hist.append(f"[{ts}] {text}")
    state["history"] = hist[-25:]
    save_bot_state(state)


class TelegramCurlClient:
    def __init__(self, token: str, timeout: int = 35) -> None:
        self.token = token.strip()
        self.api_base = f"https://api.telegram.org/bot{self.token}"
        self.file_base = f"https://api.telegram.org/file/bot{self.token}"
        self.timeout = timeout
        self._has_curl = shutil.which("curl") is not None

    def call(self, method: str, payload: Optional[Dict[str, Any]] = None, timeout: Optional[int] = None) -> Dict[str, Any]:
        url = f"{self.api_base}/{method}"
        to = timeout or self.timeout
        if self._has_curl:
            cmd = ["curl", "-sS", "--max-time", str(to), "-X", "POST", url]
            if payload is not None:
                cmd.extend(["-H", "Content-Type: application/json", "--data-raw", json.dumps(payload, ensure_ascii=False)])
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=to + 8)
                if proc.returncode != 0:
                    log_line("bot.log", f"curl error in {method}: {proc.stderr[:120]}", "WARN")
                    return {"ok": False, "description": "network_error"}
                return json.loads(proc.stdout)
            except Exception as exc:
                log_line("bot.log", f"exception in {method}: {exc}", "WARN")
                return {"ok": False, "description": redact(str(exc))[:120]}

        # urllib fallback
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=to) as resp:
                return json.loads(resp.read().decode("utf-8", errors="replace"))
        except Exception as exc:
            return {"ok": False, "description": redact(str(exc))[:120]}

    def send_message(self, chat_id: int, text: str, reply_markup: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "chat_id": chat_id,
            "text": redact(text)[:3900],
            "disable_web_page_preview": True,
        }
        if reply_markup:
            payload["reply_markup"] = reply_markup
        return self.call("sendMessage", payload)

    def answer_callback(self, callback_id: str, text: str = "") -> None:
        self.call("answerCallbackQuery", {"callback_query_id": callback_id, "text": text[:180]})

    def download_file(self, file_id: str, dest_path: Path) -> Tuple[bool, str]:
        info = self.call("getFile", {"file_id": file_id})
        if not info.get("ok"):
            return False, "تعذّر الحصول على مسار الملف من تيليجرام."
        tg_path = str(info.get("result", {}).get("file_path") or "").lstrip("/")
        if not tg_path or ".." in tg_path:
            return False, "مسار الملف غير صالح."
        url = f"{self.file_base}/{tg_path}"
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        if self._has_curl:
            proc = subprocess.run(
                ["curl", "-sS", "-L", "--max-time", "60", "-o", str(dest_path), url],
                capture_output=True, text=True, timeout=70,
            )
            if proc.returncode != 0 or not dest_path.exists():
                return False, "فشل تنزيل الملف من تيليجرام."
            return True, ""
        try:
            urllib.request.urlretrieve(url, str(dest_path))
            return True, ""
        except Exception as exc:
            return False, redact(str(exc))[:160]


def main_menu_keyboard() -> Dict[str, Any]:
    return {
        "inline_keyboard": [
            [{"text": "شاعر جديد", "callback_data": "menu:new_poet"}, {"text": "جمع قصائد شاعر", "callback_data": "menu:collect"}],
            [{"text": "استيراد ملف JSON إلى المجلة", "callback_data": "menu:import_json"}, {"text": "دفعة للمساحة", "callback_data": "menu:batch"}],
            [{"text": "إدارة المصادر", "callback_data": "menu:sources"}, {"text": "إعدادات المنظومة", "callback_data": "menu:settings"}],
            [{"text": "حالة الاتصال بالمجلة", "callback_data": "menu:health"}, {"text": "سجل العمليات", "callback_data": "menu:logs"}],
            [{"text": "إيقاف عملية جارية", "callback_data": "menu:stop"}, {"text": "المساعدة", "callback_data": "menu:help"}],
        ]
    }


def back_home_keyboard() -> Dict[str, Any]:
    return {"inline_keyboard": [[{"text": "القائمة الرئيسية", "callback_data": "menu:home"}]]}


class AlmasahaPoetryBot:
    def __init__(self, token: str, allowed_user_id: int) -> None:
        ensure_directories()
        self.allowed_user_id = allowed_user_id
        self.tg = TelegramCurlClient(token)
        self.api = AlmasahaImportClient()
        self.sources = SourceManager()
        self.state = load_bot_state()
        self.session: Dict[str, Any] = {}
        self.pending_import: Optional[Dict[str, Any]] = None
        self.job_lock = threading.Lock()
        self.job_running = False
        self.cancel_event = threading.Event()
        self.current_job_label = ""

    def is_authorized(self, user_id: Optional[int], username: str = "", action: str = "") -> bool:
        if user_id is not None and int(user_id) == self.allowed_user_id:
            return True
        log_line("security.log", f"رفض وصول غير مصرح به: user_id={user_id} username={username} action={action}", "WARN")
        return False

    def send_home(self, chat_id: int, prefix: str = "") -> None:
        text = (prefix + "\n\n" if prefix else "") + "لوحة تحكم منظومة الشعر — مجلة المساحة ALMASAHA"
        self.tg.send_message(chat_id, text, main_menu_keyboard())

    # ---------------- Background Collection Worker ----------------

    def start_collection_thread(self, chat_id: int, poet_meta: Dict[str, Any], poet_url: str, source_id: str) -> None:
        with self.job_lock:
            if self.job_running:
                self.tg.send_message(chat_id, f"توجد عملية جارية حالياً: {self.current_job_label}\nأوقفها أولاً قبل بدء عملية جديدة.", back_home_keyboard())
                return
            self.job_running = True
            self.cancel_event.clear()
            self.current_job_label = f"جمع قصائد {poet_meta.get('name', '')}"

        settings = load_settings()
        live_stream = bool(settings.get("live_streaming", False))

        def _on_poem(poem_obj: Dict[str, Any], q: Any) -> None:
            if live_stream:
                self.tg.send_message(chat_id, f"قصيدة جاهزة (بث فوري): {poem_obj.get('title')} ({q.line_count} سطر)")

        def _worker() -> None:
            try:
                self.tg.send_message(chat_id, f"بدأ جمع قصائد «{poet_meta.get('name')}» من المصدر: {source_id}...")
                res = run_collection_job(
                    poet_meta=poet_meta,
                    poet_url=poet_url,
                    source_id=source_id,
                    max_poems=int(settings.get("batch_size", 10)) if settings.get("batch_size") in (10, 20, 30) else None,
                    cancel_event=self.cancel_event,
                    on_poem_ready=_on_poem,
                )
                if not res.get("ok"):
                    self.tg.send_message(chat_id, f"فشل الجمع: {res.get('error')}", back_home_keyboard())
                    return
                rep = res["report"]
                export_path = Path(res["export_path"])
                summary = (
                    f"اكتمل جمع الشاعر: {rep['poet']}\n"
                    f"المصدر: {rep['source']}\n"
                    f"الحالة: {rep['status']}\n"
                    f"المكتشفة: {rep['discovered']} | السليمة: {rep['valid']} | المرفوضة: {rep['rejected']} | المكررة: {rep['duplicates']}\n"
                    f"الأسطر: {rep['total_lines']} | الكلمات: {rep['total_words']}\n"
                    f"المدة: {rep['duration_seconds']} ثانية\n"
                    f"حُفظ الملف محلياً في:\n{export_path}"
                )
                record_history(self.state, f"جمع {rep['poet']}: {rep['valid']} سليمة / {rep['rejected']} مرفوضة")
                self.pending_import = {
                    "path": str(export_path),
                    "data": res["collection"],
                    "filename": export_path.name,
                }
                self.tg.send_message(
                    chat_id,
                    summary,
                    {
                        "inline_keyboard": [
                            [{"text": "فحص الملف عبر المجلة", "callback_data": "import:validate"}],
                            [{"text": "تأكيد الاستيراد إلى المجلة", "callback_data": "import:confirm"}],
                            [{"text": "إلغاء", "callback_data": "import:cancel"}],
                        ]
                    },
                )
            except Exception as exc:
                log_line("bot.log", f"collection worker error: {exc}", "ERROR")
                self.tg.send_message(chat_id, f"خطأ أثناء الجمع: {redact(str(exc))[:180]}", back_home_keyboard())
            finally:
                with self.job_lock:
                    self.job_running = False
                    self.current_job_label = ""

        threading.Thread(target=_worker, daemon=True).start()

    # ---------------- JSON Document Handling ----------------

    def handle_document(self, chat_id: int, doc: Dict[str, Any]) -> None:
        filename = str(doc.get("file_name") or "import.json").strip()
        size = int(doc.get("file_size") or 0)
        file_id = str(doc.get("file_id") or "")

        if not filename.lower().endswith(".json"):
            self.tg.send_message(chat_id, "يرجى إرسال ملف بامتداد .json فقط.", back_home_keyboard())
            return
        if size <= 0 or size > MAX_DOC_BYTES:
            self.tg.send_message(chat_id, "حجم ملف JSON غير صالح أو يتجاوز 10MB.", back_home_keyboard())
            return

        safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", filename)[:80] or "upload.json"
        dest = (TEMP_DIR / f"{int(time.time())}_{safe_name}").resolve()
        if not str(dest).startswith(str(TEMP_DIR.resolve()) + os.sep):
            self.tg.send_message(chat_id, "مسار الملف غير آمن.", back_home_keyboard())
            return

        self.tg.send_message(chat_id, f"جاري تنزيل وفحص الملف: {filename}...")
        ok, err = self.tg.download_file(file_id, dest)
        if not ok:
            self.tg.send_message(chat_id, err, back_home_keyboard())
            return

        try:
            data = json.loads(dest.read_text(encoding="utf-8"))
        except Exception as exc:
            self.tg.send_message(chat_id, f"صيغة JSON غير صالحة: {str(exc)[:180]}", back_home_keyboard())
            return

        local_check = validate_collection_file(dest)
        poet_name = local_check.get("poet_name") or "غير محدد"
        poems_count = local_check.get("poems_count", 0)
        media_count = local_check.get("media_count", 0)
        status_label = str(data.get("poet", {}).get("status") or load_settings().get("default_status", "draft")) if isinstance(data, dict) else "draft"

        self.pending_import = {"path": str(dest), "data": data, "filename": filename}

        # Pre-check against website API when configured
        api_note = ""
        new_count = "?"
        existing_count = "?"
        if self.api.is_configured()[0]:
            code, vres = self.api.validate(data)
            if code == 200 and isinstance(vres.get("summary"), dict):
                s = vres["summary"]
                new_count = str(s.get("newPoems", 0))
                existing_count = str(s.get("existingPoems", 0) + s.get("conflictPoems", 0))
                api_note = f"\nفحص الخادم: {'سليم' if vres.get('valid') else 'توجد ملاحظات'}"
            else:
                api_note = f"\nملاحظة فحص الخادم: {vres.get('error', f'HTTP {code}')}"
        else:
            api_note = "\nملاحظة: SITE_API_URL أو SITE_BOT_SECRET غير مضبوط — الفحص محلي فقط."

        errs_preview = ""
        if local_check.get("errors"):
            errs_preview = "\nالأخطاء:\n- " + "\n- ".join(local_check["errors"][:5])

        summary = (
            f"ملخص ملف JSON جاهز للمراجعة:\n"
            f"الملف: {filename}\n"
            f"الصيغة: {local_check.get('format') or 'غير محددة'}\n"
            f"الشاعر: {poet_name}\n"
            f"عدد القصائد: {poems_count} | الوسائط: {media_count}\n"
            f"حالة النشر المطلوبة: {status_label}\n"
            f"عناصر جديدة: {new_count} | موجودة/متعارضة: {existing_count}"
            f"{api_note}{errs_preview}\n\n"
            f"لن يتم الاستيراد إلا بعد ضغط «تأكيد الاستيراد»."
        )
        self.tg.send_message(
            chat_id,
            summary,
            {
                "inline_keyboard": [
                    [{"text": "تأكيد الاستيراد", "callback_data": "import:confirm"}],
                    [{"text": "فحص الملف فقط", "callback_data": "import:validate"}],
                    [{"text": "إلغاء", "callback_data": "import:cancel"}],
                ]
            },
        )

    # ---------------- Photo Handling (for New Poet flow) ----------------

    def handle_photo(self, chat_id: int, photos: List[Dict[str, Any]]) -> None:
        if self.session.get("flow") != "new_poet" or self.session.get("step") != "photo":
            self.tg.send_message(chat_id, "لاستخدام الصورة ضمن ملف شاعر، ابدأ من «شاعر جديد».", back_home_keyboard())
            return
        best = photos[-1]
        dest = TEMP_DIR / f"poet_photo_{int(time.time())}.jpg"
        ok, err = self.tg.download_file(str(best.get("file_id")), dest)
        if not ok:
            self.tg.send_message(chat_id, err)
            return

        if self.api.is_configured()[0]:
            code, res = self.api.upload_media(dest, bucket="author-avatars", alt=f"صورة {self.session['data'].get('name', 'شاعر')}")
            if code == 200 and res.get("success"):
                media = res.get("media", {})
                self.session["data"]["media"] = {
                    "type": "image",
                    "url": media.get("url"),
                    "mediaId": media.get("mediaId"),
                    "alt": f"صورة {self.session['data'].get('name', 'شاعر')}",
                }
                self.tg.send_message(chat_id, "تم رفع صورة الشاعر بنجاح.")
            else:
                self.tg.send_message(chat_id, f"تعذّر رفع الصورة الآن: {res.get('error', f'HTTP {code}')}. يمكنك المتابعة دون صورة.")
        else:
            self.session["data"]["local_photo_path"] = str(dest)
            self.tg.send_message(chat_id, "تم حفظ الصورة محلياً (لم يُضبط ربط الموقع بعد).")

        self.session["step"] = "status"
        self.tg.send_message(
            chat_id,
            "اختر حالة النشر:",
            {"inline_keyboard": [[{"text": "draft (مسودة — آمن)", "callback_data": "np:status:draft"}], [{"text": "published (نشر مباشر)", "callback_data": "np:status:published"}]]},
        )

    # ---------------- Callback Routing ----------------

    def handle_callback(self, cb: Dict[str, Any]) -> None:
        cb_id = str(cb.get("id"))
        user = cb.get("from") or {}
        chat_id = int((cb.get("message") or {}).get("chat", {}).get("id") or user.get("id"))
        data = str(cb.get("data") or "")

        if not self.is_authorized(user.get("id"), str(user.get("username") or ""), data):
            self.tg.answer_callback(cb_id, "غير مصرح لك باستخدام هذا البوت.")
            return
        self.tg.answer_callback(cb_id)

        if data == "menu:home":
            self.session = {}
            self.send_home(chat_id)
            return

        if data == "menu:help":
            self.tg.send_message(
                chat_id,
                "طريقة الاستخدام السريعة:\n"
                "1) أرسل ملف JSON مباشرة كمرفق Document في أي وقت لفحصه واستيراده.\n"
                "2) استخدم «شاعر جديد» لتسجيل بيانات الشاعر خطوة بخطوة.\n"
                "3) استخدم «جمع قصائد شاعر» لجلب وتنظيف القصائد من المصدر النشط.\n"
                "4) استخدم «دفعة للمساحة» لتجهيز 10 أو 20 أو 30 قصيدة يدوياً.\n"
                "5) استخدم «إدارة المصادر» لتبديل أو إضافة/تعطيل مواقع الجمع.",
                back_home_keyboard(),
            )
            return

        if data == "menu:health":
            if not self.api.is_configured()[0]:
                self.tg.send_message(chat_id, "ربط الموقع غير مكتمل: اضبط SITE_API_URL و SITE_BOT_SECRET في config/.env.", back_home_keyboard())
                return
            code, res = self.api.health()
            if code == 200 and res.get("success"):
                t = res.get("tables", {})
                self.tg.send_message(
                    chat_id,
                    f"الاتصال بالمجلة: متصل بنجاح\n"
                    f"جدول الشعراء: {'جاهز' if t.get('poets') else 'غير جاهز'}\n"
                    f"جدول المقالات/القصائد: {'جاهز' if t.get('articles') else 'غير جاهز'}\n"
                    f"جدول الوسائط: {'جاهز' if t.get('media') else 'غير جاهز'}",
                    back_home_keyboard(),
                )
            else:
                self.tg.send_message(chat_id, f"فشل الاتصال بالمجلة (HTTP {code}): {res.get('error', '')}", back_home_keyboard())
            return

        if data == "menu:logs":
            hist = self.state.get("history", [])[-10:]
            msg = "آخر العمليات:\n" + ("\n".join(hist) if hist else "لا توجد عمليات مسجلة بعد.")
            self.tg.send_message(chat_id, msg, back_home_keyboard())
            return

        if data == "menu:stop":
            if self.job_running:
                self.cancel_event.set()
                self.tg.send_message(chat_id, f"تم إرسال طلب إيقاف للعملية: {self.current_job_label}", back_home_keyboard())
            else:
                self.tg.send_message(chat_id, "لا توجد عملية جمع جارية حالياً.", back_home_keyboard())
            return

        if data == "menu:import_json":
            self.tg.send_message(
                chat_id,
                "أرسل الآن ملف JSON كمرفق Document إلى هذه المحادثة.\nسيتم فحصه وعرض ملخص كامل وزر تأكيد قبل أي استيراد.",
                back_home_keyboard(),
            )
            return

        if data == "import:cancel":
            self.pending_import = None
            self.send_home(chat_id, "تم إلغاء عملية الاستيراد.")
            return

        if data == "import:validate":
            if not self.pending_import:
                self.tg.send_message(chat_id, "لا يوجد ملف قيد الانتظار.", back_home_keyboard())
                return
            code, res = self.api.validate(self.pending_import["data"])
            if code == 200:
                s = res.get("summary", {})
                self.tg.send_message(
                    chat_id,
                    f"نتيجة الفحص عبر المجلة:\n"
                    f"الحالة: {'سليم' if res.get('valid') else 'يحتوي أخطاء'}\n"
                    f"الشعراء: {s.get('poetsCount', 0)} (جدد: {s.get('newPoets', 0)}, موجودون: {s.get('existingPoets', 0)})\n"
                    f"القصائد: {s.get('poemsCount', 0)} (جديدة: {s.get('newPoems', 0)}, موجودة: {s.get('existingPoems', 0)}, متعارضة: {s.get('conflictPoems', 0)})\n"
                    f"أخطاء: {s.get('errorCount', 0)} | تحذيرات: {s.get('warningCount', 0)}",
                    back_home_keyboard(),
                )
            else:
                self.tg.send_message(chat_id, f"تعذّر الفحص (HTTP {code}): {res.get('error', '')}", back_home_keyboard())
            return

        if data == "import:confirm":
            if not self.pending_import:
                self.tg.send_message(chat_id, "لا يوجد ملف قيد الانتظار.", back_home_keyboard())
                return
            pending = self.pending_import
            settings = load_settings()
            self.tg.send_message(chat_id, f"جاري استيراد «{pending['filename']}» إلى مجلة المساحة...")
            code, res = self.api.import_collection(
                pending["data"],
                duplicate_policy=str(settings.get("duplicate_policy", "skip")),
                allow_update=False,
                confirm_publish=bool(settings.get("auto_publish", False)),
                backup_label=Path(pending["filename"]).stem,
            )
            if code == 200 and isinstance(res.get("report"), dict):
                r = res["report"]
                msg = (
                    f"نتيجة الاستيراد ({pending['filename']}):\n"
                    f"الشعراء — مضاف: {r['poetsAdded']} | محدّث: {r['poetsUpdated']} | متخطّى: {r['poetsSkipped']} | فاشل: {r['poetsFailed']}\n"
                    f"القصائد — مضافة: {r['poemsAdded']} | محدّثة: {r['poemsUpdated']} | متخطّاة: {r['poemsSkipped']} | تعارض: {r['poemsConflict']} | فاشلة: {r['poemsFailed']}\n"
                    f"المدة: {r['durationMs']}ms"
                )
                record_history(self.state, f"استيراد {pending['filename']}: +{r['poemsAdded']} قصيدة")
                self.pending_import = None
                self.send_home(chat_id, msg)
            else:
                self.tg.send_message(chat_id, f"فشل الاستيراد (HTTP {code}): {res.get('error', 'خطأ غير معروف')}", back_home_keyboard())
            return

        # -------- New Poet Flow --------
        if data == "menu:new_poet":
            self.session = {"flow": "new_poet", "step": "name", "data": {}}
            self.tg.send_message(chat_id, "أدخل اسم الشاعر:")
            return
        if data.startswith("np:era:") and self.session.get("flow") == "new_poet":
            self.session["data"]["era"] = data.split("np:era:", 1)[1]
            self.session["step"] = "school"
            kb = {"inline_keyboard": [[{"text": s, "callback_data": f"np:school:{s}"}] for s in SCHOOLS]}
            self.tg.send_message(chat_id, "اختر المدرسة الأدبية:", kb)
            return
        if data.startswith("np:school:") and self.session.get("flow") == "new_poet":
            self.session["data"]["school"] = data.split("np:school:", 1)[1]
            self.session["step"] = "birthYear"
            self.tg.send_message(chat_id, "أدخل سنة الميلاد (أو اكتب تخطي):")
            return
        if data == "np:alive" and self.session.get("flow") == "new_poet":
            self.session["data"]["deathYear"] = ""
            self.session["step"] = "birthPlace"
            self.tg.send_message(chat_id, "أدخل مكان الميلاد (أو اكتب تخطي):")
            return
        if data == "np:skip_bio" and self.session.get("flow") == "new_poet":
            self.session["data"]["biography"] = ""
            self.session["step"] = "photo"
            self.tg.send_message(chat_id, "أرسل صورة الشاعر الآن أو اضغط تخطي:", {"inline_keyboard": [[{"text": "تخطي الصورة", "callback_data": "np:skip_photo"}]]})
            return
        if data == "np:skip_photo" and self.session.get("flow") == "new_poet":
            self.session["step"] = "status"
            self.tg.send_message(chat_id, "اختر حالة النشر:", {"inline_keyboard": [[{"text": "draft (مسودة — آمن)", "callback_data": "np:status:draft"}], [{"text": "published (نشر مباشر)", "callback_data": "np:status:published"}]]})
            return
        if data.startswith("np:status:") and self.session.get("flow") == "new_poet":
            st = data.split("np:status:", 1)[1]
            self.session["data"]["status"] = "published" if st == "published" else "draft"
            self.session["step"] = "confirm"
            d = self.session["data"]
            summary = (
                f"ملخص الشاعر الجديد:\n"
                f"الاسم: {d.get('name')}\nالعصر: {d.get('era')}\nالمدرسة: {d.get('school')}\n"
                f"الميلاد: {d.get('birthYear', '')} — {d.get('birthPlace', '')}\n"
                f"الوفاة: {d.get('deathYear', 'حي')} — {d.get('deathPlace', '')}\n"
                f"الجنسية: {d.get('nationality', '')}\nالحالة: {d.get('status')}"
            )
            self.tg.send_message(chat_id, summary, {"inline_keyboard": [[{"text": "تأكيد الحفظ وتجهيز JSON", "callback_data": "np:save"}], [{"text": "إلغاء", "callback_data": "menu:home"}]]})
            return
        if data == "np:save" and self.session.get("flow") == "new_poet":
            d = self.session["data"]
            col = build_almasaha_collection(d, [], default_status=d.get("status", "draft"))
            ep, _ = save_export_and_report(col, {"poet": d.get("name"), "action": "new_poet_profile", "timestamp": datetime.now().isoformat()})
            record_history(self.state, f"إنشاء ملف شاعر: {d.get('name')}")
            self.session = {}
            self.pending_import = {"path": str(ep), "data": col, "filename": ep.name}
            self.tg.send_message(
                chat_id,
                f"تم حفظ ملف الشاعر في:\n{ep}\nيمكنك استيراده الآن أو إرسال رابط صفحته لجمع قصائده.",
                {"inline_keyboard": [[{"text": "استيراد ملف الشاعر للمجلة", "callback_data": "import:confirm"}], [{"text": "جمع قصائد هذا الشاعر", "callback_data": "menu:collect"}], [{"text": "القائمة الرئيسية", "callback_data": "menu:home"}]]},
            )
            return

        # -------- Collect Poems Flow --------
        if data == "menu:collect":
            srcs = [s for s in self.sources.list_sources() if s.get("enabled", True)]
            if not srcs:
                self.tg.send_message(chat_id, "لا توجد مصادر جمع مفعّلة.", back_home_keyboard())
                return
            self.session = {"flow": "collect", "step": "source"}
            kb = {"inline_keyboard": [[{"text": f"{s['name']} ({s['id']})", "callback_data": f"col:src:{s['id']}"}] for s in srcs]}
            kb["inline_keyboard"].append([{"text": "القائمة الرئيسية", "callback_data": "menu:home"}])
            self.tg.send_message(chat_id, "اختر مصدر الجمع:", kb)
            return
        if data.startswith("col:src:") and self.session.get("flow") == "collect":
            self.session["source_id"] = data.split("col:src:", 1)[1]
            self.session["step"] = "poet_name"
            self.tg.send_message(chat_id, "أدخل اسم الشاعر أو أرسل رابط صفحته مباشرة:")
            return
        if data.startswith("col:pick:") and self.session.get("flow") == "collect":
            idx = int(data.split("col:pick:", 1)[1])
            cands = self.session.get("candidates", [])
            if 0 <= idx < len(cands):
                chosen = cands[idx]
                self.start_collection_thread(chat_id, {"name": chosen["name"]}, chosen["url"], self.session["source_id"])
                self.session = {}
            return

        # -------- Manual Batch ("دفعة للمساحة") --------
        if data == "menu:batch":
            self.tg.send_message(
                chat_id,
                "اختر حجم دفعة المساحة:",
                {"inline_keyboard": [[{"text": "10 قصائد", "callback_data": "batch:10"}, {"text": "20 قصيدة", "callback_data": "batch:20"}, {"text": "30 قصيدة", "callback_data": "batch:30"}], [{"text": "القائمة الرئيسية", "callback_data": "menu:home"}]]},
            )
            return
        if data.startswith("batch:"):
            target = int(data.split("batch:", 1)[1])
            self.session = {"flow": "batch", "step": "poet_name", "target": target, "poems": []}
            self.tg.send_message(chat_id, f"دفعة للمساحة ({target} قصيدة). أدخل اسم الشاعر:")
            return

        # -------- Sources Management --------
        if data == "menu:sources":
            cfg = self.sources.load()
            active = cfg.get("active_source")
            rows: List[List[Dict[str, str]]] = []
            for s in cfg.get("sources", []):
                mark = "★ " if s["id"] == active else ""
                st = "مفعّل" if s.get("enabled", True) else "معطّل"
                rows.append([
                    {"text": f"{mark}{s['name']} [{st}]", "callback_data": f"src:use:{s['id']}"},
                    {"text": "تعطيل" if s.get("enabled", True) else "تفعيل", "callback_data": f"src:toggle:{s['id']}"},
                    {"text": "اختبار", "callback_data": f"src:test:{s['id']}"},
                ])
            rows.append([{"text": "القائمة الرئيسية", "callback_data": "menu:home"}])
            self.tg.send_message(chat_id, "إدارة مصادر الجمع (اضغط الاسم لجعله نشطاً):", {"inline_keyboard": rows})
            return
        if data.startswith("src:use:"):
            sid = data.split("src:use:", 1)[1]
            self.sources.set_active(sid)
            s = load_settings()
            s["active_source"] = sid
            save_settings(s)
            self.tg.send_message(chat_id, f"تم تعيين المصدر النشط إلى: {sid}", back_home_keyboard())
            return
        if data.startswith("src:toggle:"):
            sid = data.split("src:toggle:", 1)[1]
            src = self.sources.get_source(sid)
            if src:
                new_state = not bool(src.get("enabled", True))
                self.sources.toggle_source(sid, new_state)
                self.tg.send_message(chat_id, f"المصدر {sid} الآن: {'مفعّل' if new_state else 'معطّل'}", back_home_keyboard())
            return
        if data.startswith("src:test:"):
            sid = data.split("src:test:", 1)[1]
            src = self.sources.get_source(sid)
            if src:
                _, msg = build_adapter(src).probe()
                self.tg.send_message(chat_id, f"اختبار {sid}: {msg}", back_home_keyboard())
            return

        # -------- Settings Panel --------
        if data == "menu:settings":
            self._send_settings_panel(chat_id)
            return
        if data.startswith("set:"):
            self._handle_setting_change(chat_id, data)
            return

    def _send_settings_panel(self, chat_id: int) -> None:
        s = load_settings()
        kb = {
            "inline_keyboard": [
                [{"text": f"حد الدفعة: {s['batch_size']} (تبديل)", "callback_data": "set:batch"}],
                [{"text": f"البث الفوري للقصائد: {'تشغيل' if s['live_streaming'] else 'إيقاف'}", "callback_data": "set:live"}],
                [{"text": f"النشر التلقائي: {'تشغيل' if s['auto_publish'] else 'إيقاف'}", "callback_data": "set:autopub"}],
                [{"text": f"الوضع الافتراضي: {s['default_status']}", "callback_data": "set:status"}],
                [{"text": f"سياسة التكرار: {s['duplicate_policy']}", "callback_data": "set:duppolicy"}],
                [{"text": "القائمة الرئيسية", "callback_data": "menu:home"}],
            ]
        }
        self.tg.send_message(chat_id, "إعدادات المنظومة (تُحفظ محلياً وتُزامَن مع المجلة عند توفر الاتصال):", kb)

    def _handle_setting_change(self, chat_id: int, data: str) -> None:
        s = load_settings()
        if data == "set:batch":
            s["batch_size"] = 20 if s["batch_size"] == 10 else 30 if s["batch_size"] == 20 else 10
        elif data == "set:live":
            s["live_streaming"] = not bool(s["live_streaming"])
        elif data == "set:autopub":
            s["auto_publish"] = not bool(s["auto_publish"])
        elif data == "set:status":
            s["default_status"] = "published" if s["default_status"] == "draft" else "draft"
        elif data == "set:duppolicy":
            s["duplicate_policy"] = "update" if s["duplicate_policy"] == "skip" else "skip"
        save_settings(s)
        if self.api.is_configured()[0]:
            self.api.update_settings({
                "batch_size": s["batch_size"],
                "live_streaming": s["live_streaming"],
                "auto_publish": s["auto_publish"],
                "default_status": s["default_status"],
                "active_source": s["active_source"],
                "duplicate_policy": s["duplicate_policy"],
            })
        self._send_settings_panel(chat_id)

    # ---------------- Text Message Routing ----------------

    def handle_text(self, chat_id: int, text: str) -> None:
        msg = (text or "").strip()
        if msg in ("/start", "/menu"):
            self.session = {}
            self.send_home(chat_id)
            return
        if msg == "/help":
            self.handle_callback({"id": "0", "from": {"id": self.allowed_user_id}, "message": {"chat": {"id": chat_id}}, "data": "menu:help"})
            return

        flow = self.session.get("flow")
        step = self.session.get("step")

        if flow == "new_poet":
            d = self.session["data"]
            val = "" if msg == "تخطي" else msg
            if step == "name":
                d["name"] = msg
                self.session["step"] = "era"
                kb = {"inline_keyboard": [[{"text": e, "callback_data": f"np:era:{e}"}] for e in ERAS]}
                self.tg.send_message(chat_id, "اختر العصر الأدبي:", kb)
            elif step == "birthYear":
                d["birthYear"] = val
                self.session["step"] = "deathYear"
                self.tg.send_message(chat_id, "أدخل سنة الوفاة أو اضغط «لا يزال حياً»:", {"inline_keyboard": [[{"text": "لا يزال حياً", "callback_data": "np:alive"}]]})
            elif step == "deathYear":
                d["deathYear"] = val
                self.session["step"] = "birthPlace"
                self.tg.send_message(chat_id, "أدخل مكان الميلاد (أو اكتب تخطي):")
            elif step == "birthPlace":
                d["birthPlace"] = val
                self.session["step"] = "deathPlace"
                self.tg.send_message(chat_id, "أدخل مكان الوفاة (أو اكتب تخطي):")
            elif step == "deathPlace":
                d["deathPlace"] = val
                self.session["step"] = "nationality"
                self.tg.send_message(chat_id, "أدخل الجنسية (أو اكتب تخطي):")
            elif step == "nationality":
                d["nationality"] = val
                self.session["step"] = "biography"
                self.tg.send_message(chat_id, "ألصق السيرة الذاتية كاملة دفعة واحدة أو اضغط تخطي:", {"inline_keyboard": [[{"text": "تخطي السيرة", "callback_data": "np:skip_bio"}]]})
            elif step == "biography":
                d["biography"] = val
                self.session["step"] = "photo"
                self.tg.send_message(chat_id, "أرسل صورة الشاعر أو اضغط تخطي:", {"inline_keyboard": [[{"text": "تخطي الصورة", "callback_data": "np:skip_photo"}]]})
            return

        if flow == "collect" and step == "poet_name":
            src_id = self.session["source_id"]
            if msg.startswith("http://") or msg.startswith("https://"):
                self.start_collection_thread(chat_id, {"name": "شاعر"}, msg, src_id)
                self.session = {}
                return
            src_cfg = self.sources.get_source(src_id)
            if not src_cfg:
                self.send_home(chat_id, "المصدر غير موجود.")
                return
            self.tg.send_message(chat_id, f"جاري البحث عن «{msg}»...")
            cands = build_adapter(src_cfg).search_poet_urls(msg)
            if not cands:
                self.tg.send_message(chat_id, "لم يتم العثور على نتائج تلقائياً. يمكنك إرسال رابط صفحة الشاعر مباشرة.", back_home_keyboard())
                return
            self.session["candidates"] = cands[:8]
            kb = {"inline_keyboard": [[{"text": c["name"][:48], "callback_data": f"col:pick:{i}"}] for i, c in enumerate(cands[:8])]}
            kb["inline_keyboard"].append([{"text": "القائمة الرئيسية", "callback_data": "menu:home"}])
            self.tg.send_message(chat_id, f"تم العثور على {len(cands)} نتيجة. اختر الشاعر:", kb)
            return

        if flow == "batch":
            if step == "poet_name":
                self.session["poet_name"] = msg
                self.session["step"] = "poems"
                self.tg.send_message(
                    chat_id,
                    f"أرسل الآن القصائد (كل رسالة = عنوان في السطر الأول ثم النص الشعري). عند الانتهاء اكتب: تصدير\nالهدف: {self.session['target']} قصيدة.",
                )
                return
            if step == "poems":
                if msg == "تصدير":
                    poems = self.session.get("poems", [])
                    if not poems:
                        self.send_home(chat_id, "لم يتم إدخال أي قصائد.")
                        return
                    col = build_almasaha_collection({"name": self.session["poet_name"]}, poems, default_status="draft")
                    ep, _ = save_export_and_report(col, {"poet": self.session["poet_name"], "action": "manual_batch", "count": len(poems)})
                    self.pending_import = {"path": str(ep), "data": col, "filename": ep.name}
                    self.session = {}
                    self.tg.send_message(
                        chat_id,
                        f"تم تجهيز دفعة من {len(poems)} قصيدة في:\n{ep}",
                        {"inline_keyboard": [[{"text": "تأكيد الاستيراد إلى المجلة", "callback_data": "import:confirm"}], [{"text": "القائمة الرئيسية", "callback_data": "menu:home"}]]},
                    )
                    return
                lines = msg.split("\n")
                title = lines[0].strip()
                body = "\n".join(lines[1:]).strip()
                if len(title) >= 2 and body:
                    self.session["poems"].append({"title": title, "rawText": body, "text": body, "source": "manual_batch", "status": "draft"})
                    self.tg.send_message(chat_id, f"أُضيفت ({len(self.session['poems'])}/{self.session['target']}): {title}\nاكتب «تصدير» عند الانتهاء.")
                else:
                    self.tg.send_message(chat_id, "ضع العنوان في السطر الأول والنص في الأسطر التالية.")
                return

        self.send_home(chat_id)

    def process_update(self, update: Dict[str, Any]) -> None:
        uid = int(update.get("update_id") or 0)
        if uid <= int(self.state.get("last_update_id", 0)):
            return
        self.state["last_update_id"] = uid
        save_bot_state(self.state)

        if "callback_query" in update:
            self.handle_callback(update["callback_query"])
            return

        message = update.get("message")
        if not message:
            return
        user = message.get("from") or {}
        chat_id = int(message.get("chat", {}).get("id") or user.get("id"))
        if not self.is_authorized(user.get("id"), str(user.get("username") or ""), "message"):
            self.tg.send_message(chat_id, "عذراً، هذا البوت مخصّص للمطور المعتمد فقط.")
            return

        if "document" in message:
            self.handle_document(chat_id, message["document"])
        elif "photo" in message and isinstance(message["photo"], list) and message["photo"]:
            self.handle_photo(chat_id, message["photo"])
        elif "text" in message:
            self.handle_text(chat_id, str(message["text"]))

    def run_forever(self) -> None:
        log_line("bot.log", "ALMASAHA Telegram bot started.")
        offset = int(self.state.get("last_update_id", 0)) + 1
        while True:
            res = self.tg.call("getUpdates", {"offset": offset, "timeout": 25}, timeout=35)
            if not res.get("ok"):
                time.sleep(3)
                continue
            for upd in res.get("result", []):
                try:
                    self.process_update(upd)
                    offset = int(upd.get("update_id", 0)) + 1
                except Exception as exc:
                    log_line("bot.log", f"update processing error: {exc}", "ERROR")
            time.sleep(0.3)


def main() -> int:
    load_env_file()
    token = (os.environ.get("BOT_TOKEN") or "").strip()
    allowed_raw = (os.environ.get("ALLOWED_USER_ID") or "").strip()
    if not token:
        print("خطأ: BOT_TOKEN غير مضبوط في config/.env")
        return 1
    if not allowed_raw.isdigit():
        print("خطأ: ALLOWED_USER_ID غير صالح في config/.env")
        return 1

    bot = AlmasahaPoetryBot(token=token, allowed_user_id=int(allowed_raw))
    bot.run_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
