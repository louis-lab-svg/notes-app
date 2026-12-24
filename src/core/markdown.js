// Transforme le texte Markdown en HTML affichable, puis le nettoie avec
// DOMPurify pour qu'une note (importée par exemple) ne puisse pas exécuter de code.
import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import { parseLinkInner } from './links.js';
import { splitFrontmatter, tagsOf } from './frontmatter.js';

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Fonction « cette note existe-t-elle ? », fournie à chaque rendu.
let noteExists = () => true;

const md = new Marked({ gfm: true, breaks: true });

// Extension : [[Note]] et [[Note|texte]] deviennent des liens cliquables.
md.use({
  extensions: [
    {
      name: 'wikilink',
      level: 'inline',
      start(src) {
        const i = src.indexOf('[[');
        return i < 0 ? undefined : i;
      },
      tokenizer(src) {
        const m = /^!?\[\[([^[\]\n]+?)\]\]/.exec(src);
        const link = m && parseLinkInner(m[1]);
        if (!link) return undefined;
        return { type: 'wikilink', raw: m[0], target: link.target, text: link.alias || link.target };
      },
      renderer(token) {
        const cls = noteExists(token.target) ? 'wikilink' : 'wikilink missing';
        return `<a href="#" class="${cls}" data-target="${escapeHtml(token.target)}">${escapeHtml(token.text)}</a>`;
      },
    },
  ],
});

// ---------- Propriétés (bloc YAML du haut de la note) ----------

/** Une valeur de propriété : le Markdown en ligne est interprété ([[liens]], adresses web…). */
const inline = (text) => md.parseInline(String(text));

function propValueHtml(key, value) {
  if (/^tags?$/i.test(key)) {
    const tags = tagsOf([{ key, value }]);
    return tags.length
      ? tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join(' ')
      : '<span class="empty-value">vide</span>';
  }
  if (Array.isArray(value)) {
    return value.length
      ? value.map((v) => `<span class="chip">${inline(v)}</span>`).join(' ')
      : '<span class="empty-value">vide</span>';
  }
  return value === '' ? '<span class="empty-value">vide</span>' : inline(value);
}

/** Le bloc « Propriétés » repliable, ou le YAML tel quel s'il n'a pas pu être lu. */
export function propertiesHtml({ raw, props, error }) {
  if (raw === null) return '';
  if (error) {
    return (
      '<details class="props" open><summary>Propriétés <small>(format non reconnu, affichées telles quelles)</small></summary>' +
      `<pre><code>${escapeHtml(raw)}</code></pre></details>`
    );
  }
  if (!props.length) return '';
  const rows = props
    .map(({ key, value }) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${propValueHtml(key, value)}</td></tr>`)
    .join('');
  return (
    `<details class="props" open><summary>Propriétés <small>(${props.length})</small></summary>` +
    `<table class="props-table"><tbody>${rows}</tbody></table></details>`
  );
}

/**
 * Markdown → HTML, SANS nettoyage (utilisable dans les tests, hors navigateur).
 * @param exists (titre) => booléen, pour griser les liens vers des notes inexistantes
 */
export function toHtml(source, exists = () => true) {
  noteExists = exists;
  const fm = splitFrontmatter(source);
  return propertiesHtml(fm) + md.parse(fm.body);
}

/** Markdown → HTML nettoyé par DOMPurify, prêt à afficher. */
export function renderMarkdown(source, exists = () => true) {
  return DOMPurify.sanitize(toHtml(source, exists), { ADD_ATTR: ['open'] });
}
