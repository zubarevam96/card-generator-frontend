import DOMPurify from 'dompurify';

/**
 * Remove anything that can run code from card HTML, keeping inline styles and images. Cards can come
 * from JSON made by someone else, and they are rendered without Angular's sanitizer because that one
 * strips all styling. Call this on the final HTML, after variables and aliases are filled in: a value
 * can break out of the attribute it is placed in.
 */
export function sanitizeCardHtml(html: string): string {
  // FORCE_BODY keeps a <style> element that comes first in the card.
  return DOMPurify.sanitize(html, { FORCE_BODY: true });
}
