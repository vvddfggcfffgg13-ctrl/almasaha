import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { isInternalRelativeLink, parseInlineLinks } from '../../lib/articleLinks';

interface RichInlineTextProps {
  text?: string | null;
}

const LINK_CLASS =
  'text-accent underline underline-offset-4 decoration-accent/55 hover:decoration-accent hover:opacity-90 transition-colors break-words font-medium';

/**
 * Pure React safe renderer for inline clickable links inside article text.
 * Never uses dangerouslySetInnerHTML. Rejects unsafe protocols automatically.
 */
export function RichInlineText({ text }: RichInlineTextProps) {
  const segments = parseInlineLinks(text);
  if (segments.length === 0) return null;

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <Fragment key={`t-${idx}`}>{seg.value}</Fragment>;
        }

        if (isInternalRelativeLink(seg.url) && !seg.openInNewTab) {
          return (
            <Link key={`l-${idx}-${seg.start}`} to={seg.url} className={LINK_CLASS}>
              {seg.label}
            </Link>
          );
        }

        return (
          <a
            key={`l-${idx}-${seg.start}`}
            href={seg.url}
            className={LINK_CLASS}
            target={seg.openInNewTab ? '_blank' : undefined}
            rel={seg.openInNewTab ? 'noopener noreferrer' : undefined}
          >
            {seg.label}
          </a>
        );
      })}
    </>
  );
}
