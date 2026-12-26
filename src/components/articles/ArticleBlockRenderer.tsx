import type { ArticleBlock } from '../../types/database';
import { getEmbedUrl, sanitizeUrl } from '../../lib/utils';
import { EditorialImage } from '../ui/EditorialImage';

export function ArticleBlockRenderer({ blocks }: { blocks: ArticleBlock[] }) {
  return (
    <div className="space-y-7 text-[17px] leading-[1.95] text-ink-secondary">
      {blocks.map((block, index) => {
        const c = block.content || {};
        switch (block.block_type) {
          case 'paragraph':
            return (
              <p
                key={block.id || index}
                className={
                  index === 0
                    ? 'text-[18px] sm:text-[19px] leading-[1.9] text-ink font-normal'
                    : ''
                }
              >
                {c.text}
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
                <p className="font-display text-2xl sm:text-3xl text-ink leading-[1.7] max-w-2xl mx-auto">
                  «{c.text}»
                </p>
                {c.attribution && (
                  <footer className="text-xs text-ink-muted">— {c.attribution}</footer>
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
                    {c.caption}
                  </figcaption>
                )}
              </figure>
            );

          case 'list':
            return c.ordered ? (
              <ol key={block.id || index} className="list-decimal list-inside space-y-2 pr-2">
                {(c.items ?? []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ol>
            ) : (
              <ul key={block.id || index} className="list-disc list-inside space-y-2 pr-2">
                {(c.items ?? []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            );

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
                className="poem-verse text-xl sm:text-2xl text-ink text-center py-6 px-4 bg-surface-subtle/60 rounded-lg"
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
                <p className="text-sm leading-relaxed text-ink-secondary">{c.text}</p>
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
