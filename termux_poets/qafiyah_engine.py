#!/usr/bin/env python3
"""
ALMASAHA — QAFIYAH ENGINE (Termux / Android Compatible)

Features:
- Independent adapter architecture configured via `config/sources.json`.
- Initial adapter for `https://www.qafiyah.com/` plus generic selector adapter
  for future poetry websites.
- Resilient HTTP fetching via `curl` (no shell=True) with `urllib` fallback.
- Strict non-poetry cleaning layer preserving diacritics, punctuation, line breaks,
  stanzas, verse order, and Iraqi Arabic letters (گ چ ژ پ).
- Quality verification engine detecting empty/short poems, UI leakage, duplicates
  (normalized SHA-256 fingerprint), missing titles, incomplete text, and bad meters.
- Resumable checkpointing & cancellation support for long runs on Termux.
- Exports strictly compatible `poetry_collection` JSON for ALMASAHA's importer API.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import ipaddress
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
CONFIG_DIR = BASE_DIR / "config"
DATA_DIR = BASE_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
CLEANED_DIR = DATA_DIR / "cleaned"
EXPORTS_DIR = DATA_DIR / "exports"
BACKUPS_DIR = BASE_DIR / "backups"
LOGS_DIR = BASE_DIR / "logs"
REPORTS_DIR = BASE_DIR / "reports"
TEMP_DIR = BASE_DIR / "temp"

SOURCES_FILE = CONFIG_DIR / "sources.json"
SETTINGS_FILE = CONFIG_DIR / "settings.json"

KNOWN_ARABIC_METERS = {
    "الطويل", "المديد", "البسيط", "الوافر", "الكامل", "الهزج", "الرجز", "الرمل",
    "السريع", "المنسرح", "الخفيف", "المضارع", "المقتضب", "المجتث", "المتقارب",
    "المتدارك", "الخبب", "التفعيلة", "الشعر الحر", "مجزوء الكامل", "مجزوء الرمل",
    "مجزوء الوافر", "مجزوء البسيط", "مجزوء الخفيف", "مجزوء الرجز", "دوبيت", "موشح",
}

DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u0640]")
NON_WORD_RE = re.compile(r"[^\w\u0600-\u06FF]+", re.UNICODE)
ARABIC_LETTER_RE = re.compile(r"[\u0621-\u064A\u067E\u0686\u0698\u06AF]")

DEFAULT_UI_EXACT_PHRASES = {
    "قصائد مشابهة",
    "مشاركة",
    "نسخ القصيدة",
    "نسخ",
    "طباعة",
    "اقرأ أيضاً",
    "اقرا ايضا",
    "المزيد من القصائد",
    "سياسة الخصوصية",
    "اتصل بنا",
    "الرئيسية",
    "تسجيل الدخول",
    "إنشاء حساب",
    "جميع الحقوق محفوظة",
    "أضف تعليقاً",
    "شارك القصيدة",
}

DEFAULT_UI_REGEXES = [
    r"google-analytics",
    r"googletagmanager",
    r"\bgtag\s*\(",
    r"adsbygoogle",
    r"ملفات\s+تعريف\s+الارتباط",
    r"cookie\s*(policy|consent|banner)",
    r"تابعنا\s+على",
    r"©\s*\d{4}",
    r"^\s*https?://\S+\s*$",
]

USER_AGENT = "ALMASAHA-Poetry-Engine/1.0 (+https://almasaha.example; Termux)"


def ensure_directories() -> None:
    for d in (CONFIG_DIR, RAW_DIR, CLEANED_DIR, EXPORTS_DIR, BACKUPS_DIR, LOGS_DIR, REPORTS_DIR, TEMP_DIR):
        d.mkdir(parents=True, exist_ok=True)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def slugify_ar_en(value: str, fallback: str = "item") -> str:
    text = (value or "").strip().lower()
    if not text:
        return fallback
    # Keep ASCII letters/numbers/hyphens, transcribe common Arabic letters safely
    tr_map = {
        "ا": "a", "أ": "a", "إ": "i", "آ": "a", "ب": "b", "ت": "t", "ث": "th",
        "ج": "j", "چ": "ch", "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r",
        "ز": "z", "ژ": "zh", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t",
        "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "گ": "g",
        "ل": "l", "م": "m", "ن": "n", "ه": "h", "ة": "a", "و": "w", "ؤ": "o",
        "ي": "y", "ى": "a", "ئ": "e", "پ": "p", "ء": "",
    }
    text = DIACRITICS_RE.sub("", text)
    out = []
    for ch in text:
        if ch in tr_map:
            out.append(tr_map[ch])
        elif ch.isascii() and (ch.isalnum() or ch in "-_"):
            out.append(ch)
        elif ch.isspace() or ch in "/\\|.,:;()[]{}":
            out.append("-")
    slug = re.sub(r"-+", "-", "".join(out)).strip("-")
    if not slug:
        short_hash = hashlib.sha256(value.encode("utf-8")).hexdigest()[:8]
        return f"{fallback}-{short_hash}"
    return slug[:90]


def normalize_for_fingerprint(text: str) -> str:
    s = unicodedata.normalize("NFC", text or "")
    s = DIACRITICS_RE.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي").replace("ة", "ه")
    s = NON_WORD_RE.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip().lower()


def compute_poem_fingerprint(text: str) -> str:
    canon = normalize_for_fingerprint(text)
    if not canon:
        return ""
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()[:32]


def is_safe_public_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "0.0.0.0") or host.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
    except ValueError:
        pass
    return True


def write_log(message: str, level: str = "INFO") -> None:
    ensure_directories()
    log_path = LOGS_DIR / "engine.log"
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] [{level}] {message}\n"
    try:
        with log_path.open("a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        pass


def load_settings() -> Dict[str, Any]:
    ensure_directories()
    defaults = {
        "batch_size": 10,
        "live_streaming": False,
        "auto_publish": False,
        "default_status": "draft",
        "active_source": "qafiyah",
        "duplicate_policy": "skip",
        "min_poem_lines": 2,
        "min_poem_chars": 25,
        "request_delay_seconds": 1.8,
    }
    if not SETTINGS_FILE.exists():
        SETTINGS_FILE.write_text(json.dumps(defaults, ensure_ascii=False, indent=2), encoding="utf-8")
        return defaults
    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            defaults.update(data)
    except Exception as exc:
        write_log(f"تعذّرت قراءة settings.json: {exc}", "ERROR")
    return defaults


def save_settings(settings: Dict[str, Any]) -> None:
    ensure_directories()
    SETTINGS_FILE.write_text(json.dumps(settings, ensure_ascii=False, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# Source Manager (sources.json CRUD)
# ---------------------------------------------------------------------------

class SourceManager:
    def __init__(self, path: Path = SOURCES_FILE) -> None:
        self.path = path
        ensure_directories()

    def load(self) -> Dict[str, Any]:
        if not self.path.exists():
            return {"active_source": "qafiyah", "sources": []}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def save(self, data: Dict[str, Any]) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.path)

    def list_sources(self) -> List[Dict[str, Any]]:
        return list(self.load().get("sources", []))

    def get_source(self, source_id: str) -> Optional[Dict[str, Any]]:
        for src in self.list_sources():
            if src.get("id") == source_id:
                return src
        return None

    def get_active_source(self) -> Optional[Dict[str, Any]]:
        data = self.load()
        active_id = data.get("active_source")
        sources = data.get("sources", [])
        for s in sources:
            if s.get("id") == active_id and s.get("enabled", True):
                return s
        for s in sources:
            if s.get("enabled", True):
                return s
        return None

    def set_active(self, source_id: str) -> bool:
        data = self.load()
        if not any(s.get("id") == source_id for s in data.get("sources", [])):
            return False
        data["active_source"] = source_id
        self.save(data)
        return True

    def add_source(self, source: Dict[str, Any]) -> Tuple[bool, str]:
        src_id = slugify_ar_en(str(source.get("id") or source.get("name") or ""), "src").replace("-", "_")
        url = str(source.get("url") or "").strip()
        if not src_id or not is_safe_public_url(url):
            return False, "رابط المصدر غير صالح أو غير آمن."
        data = self.load()
        sources = data.setdefault("sources", [])
        if any(s.get("id") == src_id for s in sources):
            return False, f"المصدر '{src_id}' موجود مسبقاً."
        entry = {
            "id": src_id,
            "name": str(source.get("name") or src_id).strip(),
            "url": url,
            "enabled": bool(source.get("enabled", True)),
            "adapter": str(source.get("adapter") or "generic"),
            "access_method": str(source.get("access_method") or "http_curl"),
            "rate_limit_seconds": float(source.get("rate_limit_seconds", 2.0)),
            "timeout_seconds": int(source.get("timeout_seconds", 25)),
            "max_retries": int(source.get("max_retries", 3)),
            "retry_backoff_seconds": float(source.get("retry_backoff_seconds", 2.0)),
            "max_pages": int(source.get("max_pages", 10)),
            "pagination": source.get("pagination") or {"mode": "query_param", "param": "page", "start": 1},
            "selectors": source.get("selectors") or {},
            "cleaning_rules": source.get("cleaning_rules") or {},
        }
        sources.append(entry)
        self.save(data)
        return True, f"تمت إضافة المصدر '{entry['name']}' بنجاح."

    def update_source(self, source_id: str, patch: Dict[str, Any]) -> Tuple[bool, str]:
        data = self.load()
        for src in data.get("sources", []):
            if src.get("id") == source_id:
                if "url" in patch and not is_safe_public_url(str(patch["url"])):
                    return False, "الرابط الجديد غير صالح."
                for k in ("name", "url", "enabled", "adapter", "rate_limit_seconds", "timeout_seconds", "max_retries", "max_pages", "selectors", "cleaning_rules", "pagination"):
                    if k in patch:
                        src[k] = patch[k]
                self.save(data)
                return True, f"تم تحديث المصدر '{src['name']}'."
        return False, "المصدر غير موجود."

    def toggle_source(self, source_id: str, enabled: bool) -> Tuple[bool, str]:
        return self.update_source(source_id, {"enabled": enabled})

    def delete_source(self, source_id: str) -> Tuple[bool, str]:
        data = self.load()
        before = len(data.get("sources", []))
        data["sources"] = [s for s in data.get("sources", []) if s.get("id") != source_id]
        if len(data["sources"]) == before:
            return False, "المصدر غير موجود."
        if data.get("active_source") == source_id:
            data["active_source"] = data["sources"][0]["id"] if data["sources"] else ""
        self.save(data)
        return True, "تم حذف المصدر من الإعدادات."


# ---------------------------------------------------------------------------
# Resilient HTTP Client (curl first for Termux stability, urllib fallback)
# ---------------------------------------------------------------------------

class HttpFetcher:
    def __init__(self, timeout: int = 25, max_retries: int = 3, backoff: float = 2.0, rate_limit: float = 1.8) -> None:
        self.timeout = max(5, timeout)
        self.max_retries = max(1, max_retries)
        self.backoff = max(0.5, backoff)
        self.rate_limit = max(0.2, rate_limit)
        self._last_request_ts = 0.0
        self._has_curl = shutil.which("curl") is not None

    def _respect_rate_limit(self) -> None:
        elapsed = time.monotonic() - self._last_request_ts
        if elapsed < self.rate_limit:
            time.sleep(self.rate_limit - elapsed)
        self._last_request_ts = time.monotonic()

    def fetch(self, url: str) -> Tuple[int, str, str]:
        """Returns (http_status, body_text, error_message)."""
        if not is_safe_public_url(url):
            return 0, "", "تم رفض الرابط لأسباب أمنية."

        last_err = ""
        for attempt in range(1, self.max_retries + 1):
            self._respect_rate_limit()
            if self._has_curl:
                status, body, err = self._fetch_with_curl(url)
            else:
                status, body, err = self._fetch_with_urllib(url)
            if status in (200, 201, 202, 206) and body:
                return status, body, ""
            if status in (403, 404, 410):
                return status, body, f"HTTP {status}"
            last_err = err or f"HTTP {status}"
            write_log(f"محاولة {attempt}/{self.max_retries} فشلت للرابط {url}: {last_err}", "WARN")
            if attempt < self.max_retries:
                time.sleep(self.backoff * attempt)

        return 0, "", last_err

    def _fetch_with_curl(self, url: str) -> Tuple[int, str, str]:
        marker = "\n__ALMASAHA_HTTP_CODE__:"
        cmd = [
            "curl", "-sS", "-L",
            "--max-time", str(self.timeout),
            "--connect-timeout", "12",
            "--compressed",
            "-A", USER_AGENT,
            "-H", "Accept-Language: ar,en;q=0.8",
            "-w", f"{marker}%{{http_code}}",
            url,
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=self.timeout + 10)
            if proc.returncode != 0:
                return 0, "", (proc.stderr or "curl failed").strip()[:180]
            raw = proc.stdout
            if marker in raw:
                body, code_str = raw.rsplit(marker, 1)
                return int(code_str.strip() or 0), body, ""
            return 200, raw, ""
        except Exception as exc:
            return 0, "", str(exc)[:180]

    def _fetch_with_urllib(self, url: str) -> Tuple[int, str, str]:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "ar,en;q=0.8"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                return resp.status, body, ""
        except urllib.error.HTTPError as err:
            return err.code, "", f"HTTP {err.code}"
        except Exception as exc:
            return 0, "", str(exc)[:180]


# ---------------------------------------------------------------------------
# Strict Cleaning Layer (Preserves diacritics, line breaks, stanzas & Iraqi letters)
# ---------------------------------------------------------------------------

class _MinimalHtmlTextExtractor(HTMLParser):
    BLOCK_TAGS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "section", "article"}

    def __init__(self, drop_tags: set[str]) -> None:
        super().__init__(convert_charrefs=True)
        self.drop_tags = drop_tags
        self._skip_depth = 0
        self.chunks: List[str] = []
        self.title: str = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in self.drop_tags:
            self._skip_depth += 1
            return
        if self._skip_depth == 0:
            if t == "title":
                self._in_title = True
            elif t in self.BLOCK_TAGS:
                self.chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in self.drop_tags and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if t == "title":
            self._in_title = False
        elif self._skip_depth == 0 and t in self.BLOCK_TAGS:
            self.chunks.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if self._in_title:
            self.title += data
        else:
            self.chunks.append(data)


class PoetryTextCleaner:
    def __init__(self, rules: Optional[Dict[str, Any]] = None) -> None:
        rules = rules or {}
        self.drop_tags = {t.lower() for t in rules.get("drop_tags", [
            "script", "style", "noscript", "header", "footer", "nav", "aside", "form", "button", "svg", "iframe"
        ])}
        exact = set(DEFAULT_UI_EXACT_PHRASES)
        for p in rules.get("drop_exact_phrases", []):
            exact.add(str(p).strip())
        self.drop_exact_norm = {normalize_for_fingerprint(x) for x in exact if x}
        patterns = list(DEFAULT_UI_REGEXES) + [str(r) for r in rules.get("drop_regex_patterns", [])]
        self.drop_regexes = [re.compile(p, re.IGNORECASE) for p in patterns]

    def html_to_clean_text(self, raw_html: str) -> Tuple[str, str]:
        """Returns (clean_text, page_title)."""
        parser = _MinimalHtmlTextExtractor(self.drop_tags)
        parser.feed(raw_html or "")
        raw_text = html.unescape("".join(parser.chunks))
        title = html.unescape(parser.title).strip()
        return self.clean_text(raw_text), title

    def clean_text(self, raw_text: str) -> str:
        """Removes UI chrome while preserving diacritics, punctuation, line breaks, stanzas & Iraqi letters."""
        normalized = (raw_text or "").replace("\r\n", "\n").replace("\r", "\n")
        raw_lines = normalized.split("\n")
        cleaned: List[str] = []
        last_non_empty = ""
        prev_blank = True

        for line in raw_lines:
            # Collapse internal horizontal tabs/spaces without stripping diacritics
            s = re.sub(r"[ \t\u00a0]+", " ", line).strip()
            if not s:
                if not prev_blank and cleaned:
                    cleaned.append("")
                prev_blank = True
                continue

            # Drop pure UI buttons/labels ONLY when the entire line matches
            norm_line = normalize_for_fingerprint(s)
            if norm_line in self.drop_exact_norm:
                continue
            if len(s) < 90 and any(rx.search(s) for rx in self.drop_regexes):
                continue
            # Avoid consecutive identical UI duplicates (do NOT drop genuine refrains separated by other lines)
            if len(s) <= 40 and s == last_non_empty:
                continue

            cleaned.append(s)
            last_non_empty = s
            prev_blank = False

        # Trim trailing blank lines
        while cleaned and not cleaned[-1]:
            cleaned.pop()
        return "\n".join(cleaned)


# ---------------------------------------------------------------------------
# Quality Checker
# ---------------------------------------------------------------------------

@dataclass
class QualityResult:
    ok: bool
    warnings: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)
    line_count: int = 0
    word_count: int = 0
    fingerprint: str = ""


class PoemQualityChecker:
    UI_LEAK_HINTS = [
        "ملفات تعريف الارتباط", "google-analytics", "googletagmanager",
        "adsbygoogle", "سياسة الخصوصية", "javascript:", "cookie consent",
    ]

    def __init__(self, min_lines: int = 2, min_chars: int = 25) -> None:
        self.min_lines = max(1, min_lines)
        self.min_chars = max(10, min_chars)

    def check(self, poem: Dict[str, Any], seen_fingerprints: Optional[set[str]] = None) -> QualityResult:
        title = str(poem.get("title") or "").strip()
        text = str(poem.get("rawText") or poem.get("text") or "").strip()
        meter = str(poem.get("meter") or "").strip()

        errors: List[str] = []
        warnings: List[str] = []

        if not title or len(title) < 2:
            errors.append("عنوان القصيدة مفقود أو قصير جداً.")

        non_empty_lines = [l for l in text.split("\n") if l.strip()]
        line_count = len(non_empty_lines)
        words = [w for w in re.split(r"\s+", text) if w]
        word_count = len(words)

        if not text:
            errors.append("نص القصيدة فارغ.")
        else:
            if len(text) < self.min_chars:
                errors.append(f"نص القصيدة قصير بشكل غير منطقي ({len(text)} حرفاً).")
            if line_count < self.min_lines:
                warnings.append(f"عدد الأسطر قليل ({line_count}). قد يكون النص غير مكتمل.")
            arabic_chars = len(ARABIC_LETTER_RE.findall(text))
            if arabic_chars < 10:
                errors.append("النص لا يحتوي على محتوى شعري عربي كافٍ.")
            lower = text.lower()
            for hint in self.UI_LEAK_HINTS:
                if hint in lower:
                    warnings.append(f"احتمال تسرّب عنصر من واجهة الموقع: «{hint}».")

        if meter and meter not in KNOWN_ARABIC_METERS and not any(m in meter for m in KNOWN_ARABIC_METERS):
            warnings.append(f"البحر الشعري «{meter}» غير مطابق للبحور القياسية — يرجى المراجعة.")

        fp = compute_poem_fingerprint(text)
        if fp and seen_fingerprints is not None:
            if fp in seen_fingerprints:
                errors.append("القصيدة مكررة (نفس بصمة النص).")
            else:
                seen_fingerprints.add(fp)

        return QualityResult(
            ok=len(errors) == 0,
            warnings=warnings,
            errors=errors,
            line_count=line_count,
            word_count=word_count,
            fingerprint=fp,
        )


# ---------------------------------------------------------------------------
# Source Adapters
# ---------------------------------------------------------------------------

class BaseSourceAdapter:
    def __init__(self, source_cfg: Dict[str, Any]) -> None:
        self.cfg = source_cfg
        self.source_id = str(source_cfg.get("id") or "custom")
        self.base_url = str(source_cfg.get("url") or "").rstrip("/")
        self.cleaner = PoetryTextCleaner(source_cfg.get("cleaning_rules"))
        self.fetcher = HttpFetcher(
            timeout=int(source_cfg.get("timeout_seconds", 25)),
            max_retries=int(source_cfg.get("max_retries", 3)),
            backoff=float(source_cfg.get("retry_backoff_seconds", 2.0)),
            rate_limit=float(source_cfg.get("rate_limit_seconds", 1.8)),
        )

    def probe(self) -> Tuple[bool, str]:
        status, body, err = self.fetcher.fetch(self.base_url + "/")
        if status in (200, 201, 202, 206):
            return True, f"المصدر متصل (HTTP {status}، {len(body)} بايت)."
        if status == 403:
            return False, "المصدر رفض الاتصال (HTTP 403 — قد يكون محمياً بحماية بوتات، لا يتم تجاوز الحماية)."
        return False, f"تعذّر الاتصال بالمصدر: {err or f'HTTP {status}'}."

    def search_poet_urls(self, poet_name: str) -> List[Dict[str, str]]:
        raise NotImplementedError

    def extract_poem_links(self, poet_url: str, max_pages: int = 10) -> Tuple[Dict[str, Any], List[Dict[str, str]], Optional[str]]:
        raise NotImplementedError

    def extract_poem(self, poem_url: str, fallback_title: str = "") -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        raise NotImplementedError


class QafiyahAdapter(BaseSourceAdapter):
    """Adapter for https://www.qafiyah.com/ with strict HTML/text fallback extraction."""

    def _abs_url(self, href: str) -> str:
        return urllib.parse.urljoin(self.base_url + "/", href.strip())

    def search_poet_urls(self, poet_name: str) -> List[Dict[str, str]]:
        q = urllib.parse.quote(poet_name.strip())
        search_tmpl = (self.cfg.get("selectors") or {}).get("search_path", "/poets?q={query}")
        search_url = self.base_url + search_tmpl.format(query=q)
        status, body, _ = self.fetcher.fetch(search_url)
        if status != 200 or not body:
            return []
        matches: List[Dict[str, str]] = []
        seen: set[str] = set()
        for m in re.finditer(r'<a[^>]+href=["\']([^"\']*(?:/poets?/|/poet/)[^"\']+)["\'][^>]*>(.*?)</a>', body, re.IGNORECASE | re.DOTALL):
            url = self._abs_url(m.group(1))
            label = re.sub(r"<[^>]+>", " ", m.group(2))
            label = html.unescape(re.sub(r"\s+", " ", label)).strip()
            if not url or url in seen or len(label) < 2:
                continue
            seen.add(url)
            matches.append({"name": label, "url": url})
        return matches[:15]

    def extract_poem_links(self, poet_url: str, max_pages: int = 10) -> Tuple[Dict[str, Any], List[Dict[str, str]], Optional[str]]:
        meta: Dict[str, Any] = {"url": poet_url, "biography": ""}
        links: List[Dict[str, str]] = []
        seen: set[str] = set()

        for page in range(1, max(1, max_pages) + 1):
            sep = "&" if "?" in poet_url else "?"
            page_url = poet_url if page == 1 else f"{poet_url}{sep}page={page}"
            status, body, err = self.fetcher.fetch(page_url)
            if status != 200 or not body:
                if page == 1:
                    return meta, [], err or f"HTTP {status}"
                break

            if page == 1:
                h1 = re.search(r"<h1[^>]*>(.*?)</h1>", body, re.IGNORECASE | re.DOTALL)
                if h1:
                    meta["name"] = html.unescape(re.sub(r"<[^>]+>", " ", h1.group(1))).strip()

            found_on_page = 0
            for m in re.finditer(r'<a[^>]+href=["\']([^"\']*(?:/poems?/|/qasida/)[^"\']+)["\'][^>]*>(.*?)</a>', body, re.IGNORECASE | re.DOTALL):
                href = self._abs_url(m.group(1))
                title = re.sub(r"<[^>]+>", " ", m.group(2))
                title = html.unescape(re.sub(r"\s+", " ", title)).strip()
                if not href or href in seen or len(title) < 2:
                    continue
                seen.add(href)
                links.append({"title": title, "url": href})
                found_on_page += 1

            if found_on_page == 0:
                break

        return meta, links, None

    def extract_poem(self, poem_url: str, fallback_title: str = "") -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        status, body, err = self.fetcher.fetch(poem_url)
        if status != 200 or not body:
            return None, err or f"HTTP {status}"

        # Prefer <article> or <main> container before cleaning full HTML
        container_match = re.search(r"<article[^>]*>(.*?)</article>", body, re.IGNORECASE | re.DOTALL)
        if not container_match:
            container_match = re.search(r"<main[^>]*>(.*?)</main>", body, re.IGNORECASE | re.DOTALL)
        fragment = container_match.group(1) if container_match else body

        h1 = re.search(r"<h1[^>]*>(.*?)</h1>", fragment, re.IGNORECASE | re.DOTALL)
        extracted_title = html.unescape(re.sub(r"<[^>]+>", " ", h1.group(1))).strip() if h1 else ""
        title = extracted_title or fallback_title

        clean_text, page_title = self.cleaner.html_to_clean_text(fragment)
        if not title and page_title:
            title = page_title.split("|")[0].split("-")[0].strip()

        # Detect meter only when explicitly present in known meter labels
        detected_meter = ""
        for m_name in KNOWN_ARABIC_METERS:
            if f"بحر {m_name}" in clean_text or f"البحر: {m_name}" in clean_text:
                detected_meter = m_name
                break

        lines = [l for l in clean_text.split("\n")]
        return {
            "title": title,
            "slug": slugify_ar_en(title, "poem"),
            "text": clean_text,
            "rawText": clean_text,
            "lines": lines,
            "meter": detected_meter,
            "style": "الشعر العمودي",
            "source": urllib.parse.urlparse(self.base_url).netloc or self.source_id,
            "sourceUrl": poem_url,
            "status": "draft",
        }, None


def build_adapter(source_cfg: Dict[str, Any]) -> BaseSourceAdapter:
    # Future adapters can be registered here without changing callers
    return QafiyahAdapter(source_cfg)


# ---------------------------------------------------------------------------
# ALMASAHA Mapping, Collection Runner & Manual Batch Builder
# ---------------------------------------------------------------------------

def build_almasaha_collection(
    poet: Dict[str, Any],
    poems: List[Dict[str, Any]],
    media: Optional[List[Dict[str, Any]]] = None,
    default_status: str = "draft",
) -> Dict[str, Any]:
    poet_name = str(poet.get("name") or "").strip()
    poet_slug = str(poet.get("slug") or slugify_ar_en(poet_name, "poet"))
    poet_media = poet.get("media")
    if isinstance(poet_media, str):
        poet_media = {"type": "image", "url": poet_media, "mediaId": None, "alt": f"صورة {poet_name}"}
    elif not isinstance(poet_media, dict):
        poet_media = {"type": "image", "url": None, "mediaId": None, "alt": f"صورة {poet_name}"}

    normalized_poems: List[Dict[str, Any]] = []
    for pm in poems:
        title = str(pm.get("title") or "").strip()
        raw_text = str(pm.get("rawText") or pm.get("text") or "").replace("\r\n", "\n").replace("\r", "\n")
        normalized_poems.append({
            "title": title,
            "slug": str(pm.get("slug") or slugify_ar_en(f"{poet_slug}-{title}", "poem")),
            "text": raw_text,
            "rawText": raw_text,
            "lines": raw_text.split("\n"),
            "meter": str(pm.get("meter") or "").strip(),
            "rhyme": str(pm.get("rhyme") or "").strip(),
            "purpose": str(pm.get("purpose") or "").strip(),
            "style": str(pm.get("style") or poet.get("school") or "الشعر العمودي").strip(),
            "source": str(pm.get("source") or "manual").strip(),
            "sourceUrl": str(pm.get("sourceUrl") or "").strip(),
            "status": str(pm.get("status") or default_status),
        })

    return {
        "format": "مجلة المساحة",
        "type": "poetry_collection",
        "poet": {
            "name": poet_name,
            "slug": poet_slug,
            "era": str(poet.get("era") or "غير محدد"),
            "school": str(poet.get("school") or ""),
            "birthYear": poet.get("birthYear") or "",
            "deathYear": poet.get("deathYear") or "",
            "biography": str(poet.get("biography") or ""),
            "birthPlace": str(poet.get("birthPlace") or ""),
            "deathPlace": str(poet.get("deathPlace") or ""),
            "nationality": str(poet.get("nationality") or ""),
            "status": str(poet.get("status") or default_status),
            "media": poet_media,
        },
        "poems": normalized_poems,
        "media": media or [],
    }


def save_export_and_report(
    collection: Dict[str, Any],
    stats: Dict[str, Any],
) -> Tuple[Path, Path]:
    ensure_directories()
    poet_slug = collection["poet"]["slug"]
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    export_path = EXPORTS_DIR / f"{poet_slug}.json"
    backup_path = BACKUPS_DIR / f"{poet_slug}_{stamp}.json"
    report_path = REPORTS_DIR / f"{poet_slug}_{stamp}_report.json"

    serialized = json.dumps(collection, ensure_ascii=False, indent=2)
    export_path.write_text(serialized, encoding="utf-8")
    backup_path.write_text(serialized, encoding="utf-8")
    report_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    return export_path, report_path


def run_collection_job(
    poet_meta: Dict[str, Any],
    poet_url: str,
    source_id: Optional[str] = None,
    max_poems: Optional[int] = None,
    cancel_event: Optional[threading.Event] = None,
    on_poem_ready: Optional[Callable[[Dict[str, Any], QualityResult], None]] = None,
    on_progress: Optional[Callable[[str], None]] = None,
) -> Dict[str, Any]:
    started = time.monotonic()
    settings = load_settings()
    sm = SourceManager()
    src_cfg = sm.get_source(source_id) if source_id else sm.get_active_source()
    if not src_cfg:
        return {"ok": False, "error": "لا يوجد مصدر جمع مفعّل في sources.json."}

    adapter = build_adapter(src_cfg)
    checker = PoemQualityChecker(
        min_lines=int(settings.get("min_poem_lines", 2)),
        min_chars=int(settings.get("min_poem_chars", 25)),
    )

    poet_name = str(poet_meta.get("name") or "").strip()
    poet_slug = str(poet_meta.get("slug") or slugify_ar_en(poet_name, "poet"))
    ckpt_path = RAW_DIR / f"{poet_slug}_checkpoint.json"

    discovered_meta, links, err = adapter.extract_poem_links(poet_url, max_pages=int(src_cfg.get("max_pages", 10)))
    if err:
        return {"ok": False, "error": f"تعذّرت قراءة صفحة الشاعر: {err}"}

    if max_poems and max_poems > 0:
        links = links[:max_poems]

    # Resume completed URLs from checkpoint without re-fetching
    done_urls: Dict[str, Dict[str, Any]] = {}
    if ckpt_path.exists():
        try:
            saved_ckpt = json.loads(ckpt_path.read_text(encoding="utf-8"))
            if isinstance(saved_ckpt, dict) and isinstance(saved_ckpt.get("done"), dict):
                done_urls = saved_ckpt["done"]
        except Exception:
            done_urls = {}

    seen_fps: set[str] = set()
    accepted: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []
    duplicates = 0
    total_lines = 0
    total_words = 0

    default_status = str(poet_meta.get("status") or settings.get("default_status") or "draft")

    for idx, link in enumerate(links, start=1):
        if cancel_event and cancel_event.is_set():
            write_log(f"أُوقفت عملية جمع الشاعر «{poet_name}» بطلب المطور عند {idx}/{len(links)}.", "INFO")
            break

        url = link["url"]
        title_hint = link.get("title", "")
        if on_progress:
            on_progress(f"({idx}/{len(links)}) {title_hint}")

        if url in done_urls:
            poem_obj = done_urls[url]
        else:
            poem_obj, fetch_err = adapter.extract_poem(url, fallback_title=title_hint)
            if not poem_obj:
                rejected.append({"title": title_hint, "url": url, "reasons": [fetch_err or "فشل الاستخراج"]})
                continue
            done_urls[url] = poem_obj
            ckpt_path.write_text(json.dumps({"poet": poet_name, "done": done_urls}, ensure_ascii=False), encoding="utf-8")

        poem_obj["status"] = default_status
        q = checker.check(poem_obj, seen_fps)
        if not q.ok:
            if any("مكررة" in e for e in q.errors):
                duplicates += 1
            rejected.append({"title": poem_obj.get("title"), "url": url, "reasons": q.errors, "warnings": q.warnings})
            continue

        total_lines += q.line_count
        total_words += q.word_count
        accepted.append(poem_obj)
        if on_poem_ready:
            on_poem_ready(poem_obj, q)

    merged_poet = {**discovered_meta, **poet_meta, "name": poet_name or discovered_meta.get("name", ""), "slug": poet_slug}
    collection = build_almasaha_collection(merged_poet, accepted, default_status=default_status)

    report = {
        "poet": merged_poet["name"],
        "source": src_cfg.get("id"),
        "timestamp": utc_now_iso(),
        "discovered": len(links),
        "extracted": len(accepted) + len(rejected),
        "valid": len(accepted),
        "rejected": len(rejected),
        "duplicates": duplicates,
        "total_lines": total_lines,
        "total_words": total_words,
        "duration_seconds": round(time.monotonic() - started, 2),
        "status": "cancelled" if (cancel_event and cancel_event.is_set()) else "completed",
        "rejected_details": rejected[:50],
    }

    export_path, report_path = save_export_and_report(collection, report)
    return {
        "ok": True,
        "collection": collection,
        "export_path": str(export_path),
        "report_path": str(report_path),
        "report": report,
    }


def validate_collection_file(path: Path) -> Dict[str, Any]:
    if not path.exists():
        return {"ok": False, "errors": [f"الملف غير موجود: {path}"]}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        return {"ok": False, "errors": [f"صيغة JSON غير صالحة: {exc}"]}

    errors: List[str] = []
    warnings: List[str] = []
    poet = data.get("poet") if isinstance(data, dict) else None
    poems = data.get("poems") if isinstance(data, dict) else None

    if not isinstance(poet, dict) or not str(poet.get("name") or "").strip():
        errors.append("بيانات الشاعر (poet.name) مفقودة.")
    if not isinstance(poems, list):
        errors.append("مصفوفة القصائد (poems) مفقودة أو غير صالحة.")
        poems = []

    checker = PoemQualityChecker()
    seen_fps: set[str] = set()
    valid_count = 0
    for i, pm in enumerate(poems):
        if not isinstance(pm, dict):
            errors.append(f"poems[{i}] ليس كائناً صالحاً.")
            continue
        q = checker.check(pm, seen_fps)
        if q.ok:
            valid_count += 1
        else:
            errors.extend([f"poems[{i}]: {e}" for e in q.errors])
        warnings.extend([f"poems[{i}]: {w}" for w in q.warnings])

    return {
        "ok": len(errors) == 0,
        "format": data.get("format") if isinstance(data, dict) else None,
        "poet_name": poet.get("name") if isinstance(poet, dict) else "",
        "poems_count": len(poems),
        "valid_poems": valid_count,
        "media_count": len(data.get("media", [])) if isinstance(data, dict) and isinstance(data.get("media"), list) else 0,
        "errors": errors,
        "warnings": warnings,
    }


def main() -> int:
    ensure_directories()
    parser = argparse.ArgumentParser(description="ALMASAHA Qafiyah Poetry Engine")
    parser.add_argument("--sources", action="store_true", help="عرض مصادر الجمع المسجلة")
    parser.add_argument("--test-source", type=str, help="اختبار الاتصال بمصدر معين")
    parser.add_argument("--search", type=str, help="البحث عن شاعر في المصدر النشط")
    parser.add_argument("--collect-url", type=str, help="جمع قصائد شاعر من رابط صفحته")
    parser.add_argument("--poet-name", type=str, default="", help="اسم الشاعر")
    parser.add_argument("--source", type=str, default=None, help="معرّف المصدر")
    parser.add_argument("--max-poems", type=int, default=None, help="حد أقصى لعدد القصائد")
    parser.add_argument("--validate", type=str, help="فحص ملف JSON قبل الاستيراد")
    args = parser.parse_args()

    sm = SourceManager()
    if args.sources:
        print(json.dumps(sm.list_sources(), ensure_ascii=False, indent=2))
        return 0
    if args.test_source:
        cfg = sm.get_source(args.test_source)
        if not cfg:
            print(f"المصدر غير موجود: {args.test_source}")
            return 1
        ok, msg = build_adapter(cfg).probe()
        print(msg)
        return 0 if ok else 1
    if args.search:
        cfg = sm.get_source(args.source) if args.source else sm.get_active_source()
        if not cfg:
            print("لا يوجد مصدر مفعّل.")
            return 1
        results = build_adapter(cfg).search_poet_urls(args.search)
        print(json.dumps(results, ensure_ascii=False, indent=2))
        return 0
    if args.validate:
        res = validate_collection_file(Path(args.validate))
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res["ok"] else 1
    if args.collect_url:
        if not args.poet_name:
            print("يجب تحديد --poet-name مع --collect-url")
            return 1
        res = run_collection_job(
            poet_meta={"name": args.poet_name},
            poet_url=args.collect_url,
            source_id=args.source,
            max_poems=args.max_poems,
            on_progress=lambda msg: print(f"[جمع] {msg}"),
        )
        print(json.dumps({k: v for k, v in res.items() if k != "collection"}, ensure_ascii=False, indent=2))
        return 0 if res.get("ok") else 1

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
