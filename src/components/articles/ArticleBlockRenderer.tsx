import { BookOpen, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ArticleBlock } from '../../types/database';
import { getEmbedUrl, sanitizeUrl } from '../../lib/utils';
import {
  isInternalRelativeLink,
  isSourcesBlock,
  sanitizeArticleLinkUrl,
} from '../../lib/articleLinks';
import { EditorialImage } from '../ui/EditorialImage';
import { RichInlineText } from './RichInlineText';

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
                    ? 'reading-lead text-ink font-normal'
                    : ''
                }
              >
                <RichInlineText text={c.text} />
              </p>
            );

          case 'heading2':
            return (
              <h2
                key={block.id || index}
                className="font-display text-2xl sm:text-[1.75rem] font-bold text-ink pt-7 pb-2 hairline-b leading-snug tracking-tight"
              >
                <RichInlineText text={c.text} />
              </h2>
            );

          case 'heading3':
            return (
              <h3
                key={block.id || index}
                className="font-display text-xl sm:text-[1.35rem] font-bold text-ink pt-4 leading-snug"
              >
                <RichInlineText text={c.text} />
              </h3>
            );

          case 'quote':
            return (
              <blockquote
                key={block.id || index}
                className="my-12 py-8 px-4 hairline-t hairline-b text-center space-y-3"
              >
                <p className="font-poetry text-2xl sm:text-[1.85rem] text-ink leading-[1.8] max-w-2xl mx-auto">
                  «<RichInlineText text={c.text} />»
                </p>
                {c.attribution && (
                  <footer className="text-xs font-medium text-ink-muted">— {c.attribution}</footer>
                )}
              </blockquote>
            );

          case 'image':
            return (
              <figure key={block.id || index} className="my-10 space-y-2.5">
                <EditorialImage
                  src={sanitizeUrl(c.url)}
                  alt={c.alt || c.caption || 'صورة ضمن المقال'}
                  aspectClass="aspect-[16/10]"
                  className="rounded-xl"
                />
                {c.caption && (
                  <figcaption className="text-xs text-ink-muted leading-relaxed text-center max-w-xl mx-auto">
                    {c.caption}
                  </figcaption>
                )}
              </figure>
            );

          case 'list':
            return c.ordered ? (
              <ol key={block.id || index} className="list-decimal list-inside space-y-2.5 pr-2">
                {(c.items ?? []).map((item, idx) => (
                  <li key={idx}>
                    <RichInlineText text={item} />
                  </li>
                ))}
              </ol>
            ) : (
              <ul key={block.id || index} className="list-disc list-inside space-y-2.5 pr-2">
                {(c.items ?? []).map((item, idx) => (
                  <li key={idx}>
                    <RichInlineText text={item} />
                  </li>
                ))}
              </ul>
            );

          case 'divider':
            return (
              <div key={block.id || index} className="py-5 flex justify-center" aria-hidden="true">
                <span className="w-16 h-px bg-line block" />
              </div>
            );

          case 'poem_stanza':
            return (
              <div
                key={block.id || index}
                className="poem-verse text-xl sm:text-2xl text-ink text-center py-7 px-5 bg-surface-subtle/55 hairline rounded-xl my-8"
              >
                <RichInlineText text={c.text} />
              </div>
            );

          case 'callout': {
            if (isSourcesBlock(block) && Array.isArray(c.sources) && c.sources.length > 0) {
              return (
                <section
                  key={block.id || index}
                  aria-label="المصادر والمراجع"
                  className="mt-12 pt-6 hairline-t space-y-4 not-prose"
                >
                  <h3 className="font-display text-lg font-bold text-ink inline-flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-accent shrink-0" />
                    <span>{c.title?.trim() || 'المصادر والمراجع'}</span>
                  </h3>
                  <ol className="space-y-3 text-sm leading-relaxed">
                    {c.sources.map((src, srcIdx) => {
                      const safeUrl = sanitizeArticleLinkUrl(src.url);
                      const isInternal = safeUrl ? isInternalRelativeLink(safeUrl) : false;
                      const labelText =
                        src.title?.trim() || src.source_name?.trim() || safeUrl || '';
                      const openNew = Boolean(src.open_in_new_tab);

                      return (
                        <li
                          key={src.id || srcIdx}
                          className="flex items-start gap-2.5 text-ink-secondary"
                        >
                          <span className="font-mono tabular-nums text-xs text-accent font-semibold pt-0.5 shrink-0">
                            {srcIdx + 1}.
                          </span>
                          <div className="min-w-0 flex-1 break-words space-y-0.5">
                            {src.source_name?.trim() && src.title?.trim() && (
                              <span className="font-semibold text-ink">
                                {src.source_name.trim()} —{' '}
                              </span>
                            )}
                            {safeUrl ? (
                              isInternal && !openNew ? (
                                <Link
                                  to={safeUrl}
                                  className="text-accent underline underline-offset-4 decoration-accent/55 hover:decoration-accent font-medium break-words"
                                >
                                  {labelText}
                                </Link>
                              ) : (
                                <a
                                  href={safeUrl}
                                  target={openNew ? '_blank' : undefined}
                                  rel={openNew ? 'noopener noreferrer' : undefined}
                                  className="text-accent underline underline-offset-4 decoration-accent/55 hover:decoration-accent font-medium break-words inline-flex items-baseline gap-1"
                                >
                                  <span>{labelText}</span>
                                  {openNew && (
                                    <ExternalLink
                                      className="w-3 h-3 shrink-0 inline translate-y-[1px]"
                                      aria-hidden="true"
                                    />
                                  )}
                                </a>
                              )
                            ) : (
                              <span className="text-ink-secondary">{labelText}</span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            }

            return (
              <aside
                key={block.id || index}
                className="p-6 rounded-lg bg-surface-subtle hairline space-y-2"
              >
                {c.title && <h4 className="font-semibold text-ink text-sm">{c.title}</h4>}
                <p className="text-sm leading-relaxed text-ink-secondary">
                  <RichInlineText text={c.text} />
                </p>
              </aside>
            );
          }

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
