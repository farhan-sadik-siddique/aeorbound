import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown, sanitizeHref } from './SafeMarkdown';

describe('SafeMarkdown renderer and XSS protections', () => {
  it('allows only http:// and https:// links', () => {
    expect(sanitizeHref('https://www.who.int/health-topics')).toBe(
      'https://www.who.int/health-topics'
    );
    expect(sanitizeHref('http://example.com/guide')).toBe('http://example.com/guide');
    expect(sanitizeHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeHref('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHref('vbscript:msgbox(1)')).toBeNull();
  });

  it('escapes raw HTML tags as plain text and strips unsafe URL schemes', () => {
    const md = [
      '## Heading',
      'Plain text with **bold** and [safe](https://www.nhs.uk/conditions/periods/).',
      'Bad script: <script>alert(1)</script>',
      'Bad img: <img src=x onerror=alert(2)>',
      'Bad js link: [click me](javascript:alert(3))',
      'Bad data link: [open](data:text/html;base64,PHNjcmlwdD4=)',
      '- First item',
      '- Second item',
    ].join('\n');

    const html = renderToStaticMarkup(<SafeMarkdown markdown={md} />);

    // Allowed structure renders properly
    expect(html).toContain('<h3');
    expect(html).toContain('<strong');
    expect(html).toContain('href="https://www.nhs.uk/conditions/periods/"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('<ul');
    expect(html).toContain('<li');

    // Dangerous markup must NEVER appear as executable HTML tags or hrefs
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="data:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(html).toContain('click me');
    expect(html).toContain('open');
  });
});
