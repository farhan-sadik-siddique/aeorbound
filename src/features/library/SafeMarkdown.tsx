import { Fragment, type ReactNode } from 'react';

const SAFE_LINK_RE = /^https?:\/\//i;

/**
 * Validates that a Markdown link destination uses only http:// or https://.
 * Rejects javascript:, data:, vbscript:, relative file paths, and malformed URLs.
 */
export function sanitizeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!SAFE_LINK_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Renders inline bold (**text**) and safe links ([label](url)) as React nodes.
 * Never uses dangerouslySetInnerHTML; raw HTML stays literal plain text.
 */
export function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx}`} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1];
        const safeUrl = sanitizeHref(linkMatch[2]);
        if (safeUrl) {
          nodes.push(
            <a
              key={`${keyPrefix}-a-${partIdx}`}
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline hover:opacity-85 break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {label}
            </a>
          );
        } else {
          // Unsafe URL scheme: render label as harmless plain text, never as an anchor.
          nodes.push(<Fragment key={`${keyPrefix}-u-${partIdx}`}>{label}</Fragment>);
        }
      } else {
        nodes.push(token);
      }
    }
    lastIndex = tokenRe.lastIndex;
    partIdx += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export interface SafeMarkdownProps {
  markdown: string;
}

/**
 * Hand-written zero-dependency Markdown renderer supporting headings (##, ###),
 * paragraphs, unordered/ordered lists, bold text, and safe http/https links.
 * Raw HTML (for example <script> or <img onerror=...>) is never parsed as markup.
 */
export function SafeMarkdown({ markdown }: SafeMarkdownProps) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h4
          key={`h3-${i}`}
          className="font-display text-lg font-semibold text-fg pt-2 break-words"
        >
          {renderInlineMarkdown(line.slice(4), `h3-${i}`)}
        </h4>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(
        <h3
          key={`h2-${i}`}
          className="font-display text-xl font-semibold text-fg pt-3 break-words"
        >
          {renderInlineMarkdown(line.slice(3), `h2-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h3
          key={`h1-${i}`}
          className="font-display text-xl font-semibold text-fg pt-3 break-words"
        >
          {renderInlineMarkdown(line.slice(2), `h1-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`} className="list-disc pl-5 space-y-1.5 text-sm text-fg break-words">
          {items.map((item, idx) => (
            <li key={`uli-${start}-${idx}`}>
              {renderInlineMarkdown(item, `uli-${start}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${start}`}
          className="list-decimal pl-5 space-y-1.5 text-sm text-fg break-words"
        >
          {items.map((item, idx) => (
            <li key={`oli-${start}-${idx}`}>
              {renderInlineMarkdown(item, `oli-${start}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${start}`} className="text-sm text-fg break-words">
        {renderInlineMarkdown(paraLines.join(' '), `p-${start}`)}
      </p>
    );
  }

  return <div className="space-y-3">{blocks}</div>;
}
