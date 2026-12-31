#!/usr/bin/env python3
"""
ALMASAHA — Secure Bot API Client (`import_client.py`)

Communicates with `/api/bot/v1/*` on ALMASAHA using `curl` (no shell=True)
with `urllib` fallback, automatic JSON backups before/after import, secret
redaction in logs, and clean CLI commands.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
CONFIG_DIR = BASE_DIR / "config"
ENV_FILE = CONFIG_DIR / ".env"
BACKUPS_DIR = BASE_DIR / "backups"
LOGS_DIR = BASE_DIR / "logs"
REPORTS_DIR = BASE_DIR / "reports"
TEMP_DIR = BASE_DIR / "temp"


def load_env_file(path: Path = ENV_FILE) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k:
            values[k] = v
            os.environ.setdefault(k, v)
    return values


def redact(text: str) -> str:
    s = str(text or "")
    for key in ("BOT_TOKEN", "SITE_BOT_SECRET"):
        val = os.environ.get(key, "").strip()
        if val and len(val) >= 6:
            s = s.replace(val, "***REDACTED***")
    return s


def log_event(message: str, level: str = "INFO") -> None:
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        with (LOGS_DIR / "import_client.log").open("a", encoding="utf-8") as fh:
            fh.write(f"[{ts}] [{level}] {redact(message)}\n")
    except OSError:
        pass


class AlmasahaImportClient:
    def __init__(
        self,
        api_url: Optional[str] = None,
        bot_secret: Optional[str] = None,
        timeout: int = 35,
    ) -> None:
        load_env_file()
        self.api_url = (api_url or os.environ.get("SITE_API_URL") or "").strip().rstrip("/")
        self.bot_secret = (bot_secret or os.environ.get("SITE_BOT_SECRET") or "").strip()
        self.timeout = max(10, timeout)
        self._has_curl = shutil.which("curl") is not None

    def is_configured(self) -> Tuple[bool, str]:
        if not self.api_url:
            return False, "SITE_API_URL غير مضبوط في config/.env."
        if not self.bot_secret:
            return False, "SITE_BOT_SECRET غير مضبوط في config/.env."
        return True, ""

    def _request_json(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
    ) -> Tuple[int, Dict[str, Any]]:
        ok, err = self.is_configured()
        if not ok:
            return 0, {"success": False, "error": err}

        url = f"{self.api_url}{path}"
        if self._has_curl:
            marker = "\n__CODE__:"
            cmd = [
                "curl", "-sS",
                "--max-time", str(self.timeout),
                "-X", method,
                "-H", f"X-Bot-Secret: {self.bot_secret}",
                "-H", "Accept: application/json",
                "-w", f"{marker}%{{http_code}}",
            ]
            tmp_payload: Optional[Path] = None
            try:
                if payload is not None:
                    TEMP_DIR.mkdir(parents=True, exist_ok=True)
                    tmp_payload = TEMP_DIR / f"req_{datetime.now().timestamp():.6f}.json"
                    tmp_payload.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
                    cmd.extend(["-H", "Content-Type: application/json; charset=utf-8", "--data-binary", f"@{tmp_payload}"])
                cmd.append(url)
                proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=self.timeout + 10)
                if proc.returncode != 0:
                    return 0, {"success": False, "error": redact(proc.stderr or "curl request failed")[:200]}
                raw = proc.stdout
                code = 0
                if marker in raw:
                    raw, code_str = raw.rsplit(marker, 1)
                    code = int(code_str.strip() or 0)
                try:
                    return code, json.loads(raw)
                except Exception:
                    return code, {"success": False, "error": f"استجابة غير JSON ({code})."}
            finally:
                if tmp_payload and tmp_payload.exists():
                    try:
                        tmp_payload.unlink()
                    except OSError:
                        pass

        # Fallback to urllib
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
        headers = {
            "X-Bot-Secret": self.bot_secret,
            "Accept": "application/json",
        }
        if data is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8", errors="replace"))
        except urllib.error.HTTPError as err_resp:
            body = err_resp.read().decode("utf-8", errors="replace")
            try:
                return err_resp.code, json.loads(body)
            except Exception:
                return err_resp.code, {"success": False, "error": f"HTTP {err_resp.code}"}
        except Exception as exc:
            return 0, {"success": False, "error": redact(str(exc))[:200]}

    def health(self) -> Tuple[int, Dict[str, Any]]:
        return self._request_json("GET", "/api/bot/v1/health")

    def validate(self, data: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        return self._request_json("POST", "/api/bot/v1/import/validate", {"payload": data})

    def import_collection(
        self,
        data: Dict[str, Any],
        duplicate_policy: str = "skip",
        allow_update: bool = False,
        allow_conflict_overwrite: bool = False,
        confirm_publish: bool = False,
        backup_label: str = "collection",
    ) -> Tuple[int, Dict[str, Any]]:
        BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
        REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_label = "".join(c for c in backup_label if c.isalnum() or c in "-_")[:50] or "collection"

        before_path = BACKUPS_DIR / f"pre_import_{safe_label}_{stamp}.json"
        before_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

        code, res = self._request_json("POST", "/api/bot/v1/import", {
            "payload": data,
            "options": {
                "duplicatePolicy": duplicate_policy,
                "allowUpdate": allow_update,
                "allowConflictOverwrite": allow_conflict_overwrite,
                "confirmPublish": confirm_publish,
                "rollbackOnFailure": True,
            },
        })

        report_path = REPORTS_DIR / f"import_result_{safe_label}_{stamp}.json"
        report_path.write_text(json.dumps({"http_status": code, "response": res}, ensure_ascii=False, indent=2), encoding="utf-8")
        log_event(f"import {safe_label}: HTTP {code}, success={res.get('success')}")
        return code, res

    def upload_media(
        self,
        file_path: Path,
        bucket: str = "article-images",
        alt: str = "صورة شاعر",
    ) -> Tuple[int, Dict[str, Any]]:
        ok, err = self.is_configured()
        if not ok:
            return 0, {"success": False, "error": err}
        if not file_path.exists():
            return 0, {"success": False, "error": f"ملف الصورة غير موجود: {file_path}"}
        if not self._has_curl:
            return 0, {"success": False, "error": "رفع الصور يتطلب توفر أداة curl في Termux."}

        marker = "\n__CODE__:"
        url = f"{self.api_url}/api/bot/v1/media/upload"
        cmd = [
            "curl", "-sS",
            "--max-time", str(self.timeout),
            "-X", "POST",
            "-H", f"X-Bot-Secret: {self.bot_secret}",
            "-F", f"file=@{file_path}",
            "-F", f"bucket={bucket}",
            "-F", f"alt={alt}",
            "-w", f"{marker}%{{http_code}}",
            url,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=self.timeout + 15)
        if proc.returncode != 0:
            return 0, {"success": False, "error": redact(proc.stderr or "upload failed")[:200]}
        raw = proc.stdout
        code = 0
        if marker in raw:
            raw, code_str = raw.rsplit(marker, 1)
            code = int(code_str.strip() or 0)
        try:
            return code, json.loads(raw)
        except Exception:
            return code, {"success": False, "error": f"استجابة غير صالحة ({code})."}

    def get_settings(self) -> Tuple[int, Dict[str, Any]]:
        return self._request_json("GET", "/api/bot/v1/settings")

    def update_settings(self, patch: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        return self._request_json("PUT", "/api/bot/v1/settings", patch)


def main() -> int:
    parser = argparse.ArgumentParser(description="ALMASAHA Import API Client")
    parser.add_argument("--health", action="store_true", help="فحص الاتصال بالمجلة")
    parser.add_argument("--validate", type=str, help="فحص ملف JSON عبر API المجلة")
    parser.add_argument("--import-file", type=str, help="استيراد ملف JSON إلى المجلة")
    parser.add_argument("--upload-image", type=str, help="رفع صورة شاعر إلى المجلة")
    parser.add_argument("--policy", choices=("skip", "update"), default="skip")
    parser.add_argument("--allow-update", action="store_true")
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()

    client = AlmasahaImportClient()
    if args.health:
        code, res = client.health()
        print(json.dumps({"http_status": code, "response": res}, ensure_ascii=False, indent=2))
        return 0 if code == 200 and res.get("success") else 1
    if args.validate:
        data = json.loads(Path(args.validate).read_text(encoding="utf-8"))
        code, res = client.validate(data)
        print(json.dumps({"http_status": code, "response": res}, ensure_ascii=False, indent=2))
        return 0 if code == 200 and res.get("valid") else 1
    if args.import_file:
        p = Path(args.import_file)
        data = json.loads(p.read_text(encoding="utf-8"))
        code, res = client.import_collection(
            data,
            duplicate_policy=args.policy,
            allow_update=args.allow_update,
            confirm_publish=args.publish,
            backup_label=p.stem,
        )
        print(json.dumps({"http_status": code, "response": res}, ensure_ascii=False, indent=2))
        return 0 if code == 200 and res.get("success") else 1
    if args.upload_image:
        code, res = client.upload_media(Path(args.upload_image))
        print(json.dumps({"http_status": code, "response": res}, ensure_ascii=False, indent=2))
        return 0 if code == 200 and res.get("success") else 1

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
