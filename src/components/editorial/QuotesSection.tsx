import React from 'react';
import { ExternalLink, Quote } from 'lucide-react';
import {
  QUOTE_TYPE_LABELS,
  type QuoteItem,
  type VerificationBadgeType,
} from '../../services/platformService';
import { VerificationBadge } from '../ui/VerificationBadge';

interface QuotesSectionProps {
  quotes: QuoteItem[];
  title?: string;
  badgeType?: VerificationBadgeType | null;
  emptyMessage?: string;
  className?: string;
}

export const QuotesSection: React.FC<QuotesSectionProps> = ({
  quotes,
  title = 'الاقتباسات والأبيات المختارة',
  badgeType,
  emptyMessage,
  className = '',
}) => {
  if (!quotes.length && !emptyMessage) return null;

  return (
    <section className={`space-y-4 ${className}`} aria-label={title}>
      <div className="flex items-center gap-2.5 border-b border-hairline pb-3">
        <Quote className="w-5 h-5 text-accent shrink-0" />
        <h2 className="font-heading text-xl font-bold text-ink">{title}</h2>
      </div>

      {quotes.length === 0 ? (
        <p className="text-sm text-ink-muted py-4">{emptyMessage}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quotes.map((q) => (
            <blockquote
              key={q.id}
              className="relative rounded-2xl border border-hairline bg-surface p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-accent/40 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-accent bg-accent/10 px-2.5 py-0.5 rounded-full">
                    {QUOTE_TYPE_LABELS[q.quote_type] || 'مختارات'}
                  </span>
                  <Quote className="w-4 h-4 text-ink-muted/40" />
                </div>
                <p
                  className={`text-ink leading-loose whitespace-pre-line ${
                    q.quote_type === 'single_verse' ||
                    q.quote_type === 'short_verses' ||
                    q.quote_type === 'poem_excerpt'
                      ? 'font-heading text-base sm:text-lg text-center py-2'
                      : 'text-sm sm:text-base'
                  }`}
                >
                  {q.body}
                </p>
              </div>

              <footer className="pt-3 border-t border-hairline/70 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <div className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  {q.owner_name_cache && <span>{q.owner_name_cache}</span>}
                  {badgeType && <VerificationBadge type={badgeType} size="sm" />}
                </div>
                {(q.source_title || q.source_url) && (
                  <div className="inline-flex items-center gap-1 text-ink-muted">
                    {q.source_url ? (
                      <a
                        href={q.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-accent hover:underline"
                      >
                        <span>{q.source_title || 'المصدر'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span>{q.source_title}</span>
                    )}
                  </div>
                )}
              </footer>
            </blockquote>
          ))}
        </div>
      )}
    </section>
  );
};
