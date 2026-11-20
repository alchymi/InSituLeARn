import DOMPurify from 'dompurify';

/**
 * Sanitize rich HTML produced by the editor's Quill instance (ar_contents.type = 'info').
 *
 * Allowlist mirrors the Quill toolbar configured in editor/src/ui/QuillEditor.tsx
 * (headers 2/3, bold/italic/underline, lists, links) plus Quill 2's list markup
 * (`<li data-list>` + `<span class="ql-ui">`). Anything else — images, iframes,
 * inline styles, event handlers, javascript: URLs — is dropped.
 *
 * ⚠ Duplicated in apprenant/src/lib/sanitize.ts — keep both copies in sync.
 */
const CONFIG = {
  ALLOWED_TAGS: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'ol', 'ul', 'li', 'a', 'span', 'blockquote'],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'data-list'],
  ALLOW_DATA_ATTR: false,
};

let hooked = false;

export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  if (!hooked) {
    // Force safe link behaviour on every anchor that survives sanitization.
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
    hooked = true;
  }
  return DOMPurify.sanitize(html, CONFIG);
}
