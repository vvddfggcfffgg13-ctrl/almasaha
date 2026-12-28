import React from 'react';
import { Link } from 'react-router-dom';
import type { ArticleBlock } from '../../types/database';
import { parseInlineTokens } from '../../lib/articleFormatting';
import { getEmbedUrl, sanitizeUrl } from '../../lib/utils';
import { EditorialImage } from '../ui/EditorialImage';

function renderInlineContent(text?: string): React.ReactNode {
  if (!text) return null;
  const tokens = parseInlineTokens(text);
  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-bold text-ink">
            {token.text}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic">
            {token.text}
          </em>
        );
      case 'link':
        return token.external ? (
          <a
            key={idx}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline underline-offset-4 hover:text-accent-hover transition-colors break-words"
          >
            {token.text}
          </a>
        ) : (
          <Link
            key={idx}
            to={token.href}
            className="text-accent underline underline-offset-4 hover:text-accent-hover transition-colors break-words"
          >
            {token.text}
          </Link>
        );
      default:
        return <React.Fragment key={idx}>{token.text}</React.Fragment>;
    }
  });
}

export function ArticleBlockRenderer({ blocks }: { blocks: ArticleBlock[] }) {
  return (
    <div className="reading-prose space-y-7 text-ink-secondary">
      {blocks.map((block, index) => {
        const c = block.content || {};
        switch (block.block_type) {
          case 'paragraph':
            return (
              <p
                key={block.id || index}
                className={
                  index === 0
                    ? 'reading-lead text-ink font-normal whitespace-pre-line'
                    : 'whitespace-pre-line'
                }
              >
                {renderInlineContent(c.text)}
              </p>
            );

          case 'heading2':
            return (
              <h2
                key={block.id || index}
                className="font-display text-2xl sm:text-3xl font-bold text-ink pt-5 leading-snug"
              >
                {c.text}
              </h2>
            );

          case 'heading3':
            return (
              <h3
                key={block.id || index}
                className="font-display text-xl sm:text-2xl font-bold text-ink pt-3 leading-snug"
              >
                {c.text}
              </h3>
            );

          case 'quote':
            return (
              <blockquote
                key={block.id || index}
                className="my-10 py-8 hairline-t hairline-b text-center space-y-3"
              >
                <p className="font-display text-2xl sm:text-3xl text-ink leading-[1.7] max-w-2xl mx-auto whitespace-pre-line">
                  «{renderInlineContent(c.text)}»
                </p>
                {c.attribution && (
                  <footer className="text-xs text-ink-muted">— {renderInlineContent(c.attribution)}</footer>
                )}
              </blockquote>
            );

          case 'image':
            return (
              <figure key={block.id || index} className="my-9 space-y-2.5">
                <EditorialImage
                  src={sanitizeUrl(c.url)}
                  alt={c.alt || c.caption || 'صورة ضمن المقال'}
                  aspectClass="aspect-[16/10]"
                  className="rounded-lg"
                />
                {c.caption && (
                  <figcaption className="text-xs text-ink-muted leading-relaxed text-center">
                    {renderInlineContent(c.caption)}
                  </figcaption>
                )}
              </figure>
            );

          case 'list': {
            const items = (c.items ?? []).filter((item) => item.trim().length > 0);
            if (items.length === 0) return null;
            const listEl = c.ordered ? (
              <ol className="list-decimal list-inside space-y-2.5 pr-2">
                {items.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {renderInlineContent(item)}
                  </li>
                ))}
              </ol>
            ) : (
              <ul className="list-disc list-inside space-y-2.5 pr-2">
                {items.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {renderInlineContent(item)}
                  </li>
                ))}
              </ul>
            );

            if (c.title?.trim()) {
              return (
                <section
                  key={block.id || index}
                  className="mt-10 pt-6 border-t border-[var(--border-hairline)] space-y-3"
                >
                  <h3 className="font-display text-lg sm:text-xl font-bold text-ink">
                    {c.title.trim()}
                  </h3>
                  <div className="text-sm sm:text-[15px] text-ink-secondary">{listEl}</div>
                </section>
              );
            }

            return <div key={block.id || index}>{listEl}</div>;
          }

          case 'divider':
            return (
              <div key={block.id || index} className="py-4 flex justify-center" aria-hidden="true">
                <span className="w-16 h-px bg-line block" />
              </div>
            );

          case 'poem_stanza':
            return (
              <div
                key={block.id || index}
                className="poem-verse text-xl sm:text-2xl text-ink text-center py-6 px-4 bg-surface-subtle/60 rounded-lg whitespace-pre-line"
              >
                {c.text}
              </div>
            );

          case 'callout':
            return (
              <aside
                key={block.id || index}
                className="p-6 rounded-lg bg-surface-subtle hairline space-y-2"
              >
                {c.title && <h4 className="font-semibold text-ink text-sm">{c.title}</h4>}
                <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                  {renderInlineContent(c.text)}
                </p>
              </aside>
            );

          case 'audio': {
            const safe = sanitizeUrl(c.url);
            if (!safe) return null;
            return (
              <figure key={block.id || index} className="p-5 rounded-lg bg-surface-subtle hairline space-y-2">
                {c.title && <p className="text-sm font-medium text-ink">{c.title}</p>}
                <audio controls src={safe} className="w-full" preload="metadata" />
                {c.caption && <figcaption className="text-xs text-ink-muted">{c.caption}</figcaption>}
              </figure>
            );
          }

          case 'video': {
            const safe = sanitizeUrl(c.url);
            if (!safe) return null;
            const embed = getEmbedUrl(safe);
            return (
              <figure key={block.id || index} className="space-y-2.5">
                {embed ? (
                  <div className="aspect-video w-full rounded-lg overflow-hidden bg-black">
                    <iframe
                      src={embed}
                      title={c.caption || 'مادة مرئية'}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <video controls src={safe} className="w-full rounded-lg bg-black" preload="metadata" />
                )}
                {c.caption && (
                  <figcaption className="text-xs text-ink-muted text-center">{c.caption}</figcaption>
                )}
              </figure>
            );
          }

          default:
            return null;
        }
      })}
    </div>
  );
}
