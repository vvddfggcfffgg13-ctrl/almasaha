import { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { buildCanonicalUrl } from '../../lib/seo';

interface ShareButtonsProps {
  title: string;
  description?: string | null;
  path: string;
  label?: string;
}

function copyFallback(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ShareButtons({ title, description, path, label = 'مشاركة:' }: ShareButtonsProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const shareUrl = buildCanonicalUrl(path);
  const shareText = description?.trim()
    ? `${title} — ${description.trim().slice(0, 120)}`
    : title;
  const telegramText = shareText.replace(/\|\|\|/g, ' … ').replace(/\s+/g, ' ').trim();
  const telegramWebUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(telegramText)}`;
  const telegramAppUrl = `tg://msg_url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(telegramText)}`;

  const handleTelegramClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const isMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (!isMobile || typeof window === 'undefined') {
      // Desktop: let the native <a href="https://t.me/share/url?..." target="_blank"> handle it
      return;
    }

    e.preventDefault();
    let appOpened = false;
    const markOpened = () => {
      if (document.visibilityState === 'hidden') {
        appOpened = true;
      }
    };
    const markPageHide = () => {
      appOpened = true;
    };

    const cleanup = () => {
      document.removeEventListener('visibilitychange', markOpened);
      window.removeEventListener('pagehide', markPageHide);
      window.removeEventListener('blur', markPageHide);
    };

    document.addEventListener('visibilitychange', markOpened);
    window.addEventListener('pagehide', markPageHide);
    window.addEventListener('blur', markPageHide);

    // Attempt to open the installed Telegram app directly on Android/iOS
    window.location.href = telegramAppUrl;

    // Fallback to official Telegram Web share page if the app is not installed
    window.setTimeout(() => {
      cleanup();
      if (!appOpened) {
        window.location.href = telegramWebUrl;
      }
    }, 900);
  };

  const platforms = [
    {
      id: 'whatsapp',
      name: 'واتساب',
      ariaLabel: 'مشاركة عبر واتساب',
      href: `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`,
      className: 'hover:bg-[#25D366]/15 hover:text-[#128C7E] dark:hover:text-[#25D366]',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.12 1.01-2.41c.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.02.9 2.17.07.14.12.31.02.5-.1.2-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2.01 1.11.99 2.04 1.29 2.33 1.44.29.14.46.12.63-.07.17-.2.72-.84.91-1.13.2-.29.39-.24.66-.14.27.1 1.71.81 2 .95.29.14.48.22.56.34.07.12.07.7-.17 1.38z" />
        </svg>
      ),
    },
    {
      id: 'telegram',
      name: 'تيليجرام',
      ariaLabel: 'مشاركة عبر تيليجرام',
      href: telegramWebUrl,
      className: 'hover:bg-[#26A5E4]/15 hover:text-[#1D8AC0] dark:hover:text-[#26A5E4]',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      ),
    },
    {
      id: 'facebook',
      name: 'فيسبوك',
      ariaLabel: 'مشاركة عبر فيسبوك',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      className: 'hover:bg-[#1877F2]/15 hover:text-[#1877F2]',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
    },
    {
      id: 'x',
      name: 'X',
      ariaLabel: 'مشاركة عبر X',
      href: `https://x.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`,
      className: 'hover:bg-ink/10 hover:text-ink',
      icon: (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
  ];

  const handleCopyLink = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      } else {
        ok = copyFallback(shareUrl);
      }
    } catch {
      ok = copyFallback(shareUrl);
    }
    if (ok) {
      setCopied(true);
      toast('تم نسخ الرابط بنجاح.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast('تعذّر نسخ الرابط تلقائياً.', 'error');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="أزرار المشاركة">
      {label && <span className="text-xs font-medium text-ink-muted ml-1">{label}</span>}
      {platforms.map((platform) => (
        <a
          key={platform.id}
          href={platform.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={platform.id === 'telegram' ? handleTelegramClick : undefined}
          aria-label={platform.ariaLabel}
          title={platform.ariaLabel}
          className={`ios-tap w-9 h-9 rounded-full bg-surface-subtle text-ink-secondary inline-flex items-center justify-center transition-colors ${platform.className}`}
        >
          {platform.icon}
        </a>
      ))}
      <button
        type="button"
        onClick={handleCopyLink}
        aria-label="نسخ الرابط"
        title="نسخ الرابط"
        className="ios-tap h-9 px-3.5 rounded-full bg-surface-subtle text-ink-secondary hover:bg-line hover:text-ink text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Link2 className="w-3.5 h-3.5" />
        )}
        <span>{copied ? 'تم النسخ' : 'نسخ الرابط'}</span>
      </button>
    </div>
  );
}
