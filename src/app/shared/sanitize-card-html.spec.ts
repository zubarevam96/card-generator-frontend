import { sanitizeCardHtml } from './sanitize-card-html';

describe('sanitizeCardHtml', () => {
  it.each([
    ['inline styles', '<div style="color: red; display: grid">a</div>'],
    ['a leading style element', '<style>.a { color: red }</style><p class="a">a</p>'],
    ['data URL images', '<img src="data:image/png;base64,AAAA" alt="x">'],
    ['SVG', '<svg viewBox="0 0 9 9"><path d="M0 0h9v9z" fill="red"></path></svg>'],
    ['ordinary links', '<a href="https://example.com">a</a>']
  ])('keeps %s', (_case, html) => {
    expect(sanitizeCardHtml(html)).toBe(html);
  });

  it.each([
    ['event handlers', '<img src="x" onerror="run()">', 'onerror'],
    ['SVG event handlers', '<svg onload="run()"></svg>', 'onload'],
    ['scripts', '<script>run()</script>', 'script'],
    ['iframes', '<iframe srcdoc="<script>run()</script>"></iframe>', 'iframe'],
    ['javascript links', '<a href="javascript:run()">a</a>', 'javascript'],
    ['javascript links split by a line break', '<a href="java\nscript:run()">a</a>', 'script'],
    ['a value that breaks out of an attribute', '<img src="x" onerror="run()" alt="">', 'onerror']
  ])('removes %s', (_case, html, forbidden) => {
    expect(sanitizeCardHtml(html)).not.toContain(forbidden);
    expect(sanitizeCardHtml(html)).not.toContain('run()');
  });
});
