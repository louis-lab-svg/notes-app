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

// ---------- Callouts Obsidian : « > [!type]± Titre » ----------
// Types reconnus par Obsidian (avec leurs synonymes) → famille de couleur + icône.
const CALLOUTS = {
  note: { icon: '✏️' },
  abstract: { icon: '📋', aliases: ['summary', 'tldr'] },
  info: { icon: 'ℹ️' },
  todo: { icon: '☑️' },
  tip: { icon: '💡', aliases: ['hint', 'important'] },
  success: { icon: '✅', aliases: ['check', 'done'] },
  question: { icon: '❓', aliases: ['help', 'faq'] },
  warning: { icon: '⚠️', aliases: ['caution', 'attention'] },
  failure: { icon: '❌', aliases: ['fail', 'missing'] },
  danger: { icon: '⚡', aliases: ['error'] },
  bug: { icon: '🐞' },
  example: { icon: '📑' },
  quote: { icon: '💬', aliases: ['cite'] },
};
const CALLOUT_KIND = new Map();
for (const [kind, { aliases = [] }] of Object.entries(CALLOUTS)) {
  CALLOUT_KIND.set(kind, kind);
  for (const a of aliases) CALLOUT_KIND.set(a, kind);
}
const CALLOUT_HEAD = /^\[!([^\]\s]+)\]([+-]?)[ \t]*(.*)$/;

/** Décode une citation qui est un callout → { type, kind, fold, title, body } ou null. */
export function parseCallout(quoteText) {
  const [first, ...rest] = quoteText.split('\n');
  const m = first.trim().match(CALLOUT_HEAD);
  if (!m) return null;
  const type = m[1].toLowerCase();
  return {
    type,
    kind: CALLOUT_KIND.get(type) || 'note', // type inconnu : affiché comme une « note », comme Obsidian
    fold: m[2] || null, // '-' = replié, '+' = déplié, null = pas repliable
    title: m[3].trim(),
    body: rest.join('\n'),
  };
}

function calloutHtml(c) {
  const defaultTitle = c.type.charAt(0).toUpperCase() + c.type.slice(1);
  const icon = CALLOUTS[c.kind].icon;
  const title =
    `<span class="callout-icon" aria-hidden="true">${icon}</span>` +
    `<span class="callout-title-inner">${c.title ? inline(c.title) : escapeHtml(defaultTitle)}</span>`;
  const body = c.body.trim() ? `<div class="callout-content">${md.parse(c.body)}</div>` : '';
  const attrs = `class="callout" data-callout="${escapeHtml(c.kind)}"`;
  if (c.fold) {
    return `<details ${attrs}${c.fold === '+' ? ' open' : ''}><summary class="callout-title">${title}</summary>${body}</details>\n`;
  }
  return `<div ${attrs}><div class="callout-title">${title}</div>${body}</div>\n`;
}

md.use({
  renderer: {
    blockquote(token) {
      const c = parseCallout(token.text);
      return c ? calloutHtml(c) : false; // false = citation normale
    },
  },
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
