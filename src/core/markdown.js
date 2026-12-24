// Transforme le texte Markdown en HTML affichable, puis le nettoie avec
// DOMPurify pour qu'une note (importée par exemple) ne puisse pas exécuter de code.
import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { parseLinkInner, fileExtension } from './links.js';
import { runQuery } from './query.js';
import { splitFrontmatter, tagsOf } from './frontmatter.js';

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Fournis à chaque rendu : « cette note existe-t-elle ? » et la liste des notes (pour les recherches).
let noteExists = () => true;
let allNotes = [];

const md = new Marked({ gfm: true, breaks: true });

const FILE_ICONS = { canvas: '🗺️', base: '🗃️', pdf: '📕', png: '🖼️', jpg: '🖼️', jpeg: '🖼️', gif: '🖼️', svg: '🖼️', webp: '🖼️' };

// Extension : [[Note]] et [[Note|texte]] deviennent des liens cliquables.
md.use({
  extensions: [
    {
      name: 'wikilink',
      level: 'inline',
      start(src) {
        const i = src.indexOf('[[');
        if (i < 0) return undefined;
        return i > 0 && src[i - 1] === '!' ? i - 1 : i; // « ![[…]] » : intégration
      },
      tokenizer(src) {
        const m = /^(!?)\[\[([^[\]\n]+?)\]\]/.exec(src);
        const link = m && parseLinkInner(m[2]);
        if (!link) return undefined;
        return { type: 'wikilink', raw: m[0], target: link.target, text: link.alias || link.target, embed: m[1] === '!' };
      },
      renderer(token) {
        const ext = fileExtension(token.target);
        if (ext) {
          // Carte .canvas, vue .base, image, PDF… : pas importés → étiquette, et surtout pas de note vide créée au clic.
          const name = escapeHtml(token.target.split('/').pop());
          const label = token.embed ? `Contenu intégré « ${name} »` : escapeHtml(token.text);
          return (
            `<span class="file-link${token.embed ? ' embed' : ''}" title="Fichier .${ext} : à ouvrir dans Obsidian">` +
            `<span aria-hidden="true">${FILE_ICONS[ext] || '📄'}</span> ${label} <small>(.${ext}, à ouvrir dans Obsidian)</small></span>`
          );
        }
        const cls = noteExists(token.target) ? 'wikilink' : 'wikilink missing';
        return `<a href="#" class="${cls}" data-target="${escapeHtml(token.target)}">${escapeHtml(token.text)}</a>`;
      },
    },
  ],
});

// ---------- Formules LaTeX : $…$ (dans le texte) et $$…$$ (centrées), avec KaTeX ----------
// Mêmes règles qu'Obsidian : « $ » ouvrant suivi d'un caractère non blanc, « $ » fermant précédé
// d'un caractère non blanc et pas suivi d'un chiffre ; « \$ » est un vrai dollar.
// Ainsi « 5 $ et 10 $ » reste du texte.
const INLINE_MATH = /^\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/;
const DISPLAY_MATH = /^\$\$([\s\S]+?)\$\$/;
const BLOCK_MATH = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/;

function mathHtml(tex, display) {
  return katex.renderToString(tex.trim(), {
    displayMode: display,
    throwOnError: false, // une formule fausse s'affiche en rouge au lieu de casser la note
    strict: 'ignore',
    output: 'htmlAndMathml',
  });
}

md.use({
  extensions: [
    {
      name: 'mathBlock',
      level: 'block',
      start: (src) => src.match(/^ {0,3}\$\$/m)?.index,
      tokenizer(src) {
        const m = BLOCK_MATH.exec(src);
        if (m) return { type: 'mathBlock', raw: m[0], tex: m[1] };
      },
      renderer: (t) => `<div class="math-block">${mathHtml(t.tex, true)}</div>\n`,
    },
    {
      name: 'math',
      level: 'inline',
      start(src) {
        // Premier « $ » non échappé
        const m = src.match(/(?<!\\)\$/);
        return m ? m.index : undefined;
      },
      tokenizer(src) {
        let m = DISPLAY_MATH.exec(src);
        if (m) return { type: 'math', raw: m[0], tex: m[1], display: true };
        m = INLINE_MATH.exec(src);
        if (m) return { type: 'math', raw: m[0], tex: m[1], display: false };
      },
      renderer: (t) => mathHtml(t.tex, t.display),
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

// ---------- Recherches intégrées (```query) et liens vers des fichiers du Mac (file://) ----------
function queryHtml(text) {
  const { results, unsupported } = runQuery(text, allNotes);
  const head = `<div class="query-head"><span aria-hidden="true">🔎</span> Recherche <code>${escapeHtml(text.trim())}</code>`;
  if (unsupported) {
    return `<div class="query-block">${head}</div><p class="query-empty">Recherche non prise en charge par l’appli (« ${escapeHtml(unsupported)} ») : à ouvrir dans Obsidian.</p></div>\n`;
  }
  const items = results
    .slice(0, 100)
    .map((n) => `<li><a href="#" class="wikilink" data-target="${escapeHtml(n.title)}">${escapeHtml(n.title)}</a>${n.folder ? ` <small>${escapeHtml(n.folder)}</small>` : ''}</li>`)
    .join('');
  const more = results.length > 100 ? `<p class="query-empty">… et ${results.length - 100} autre(s)</p>` : '';
  const body = results.length ? `<ul>${items}</ul>${more}` : '<p class="query-empty">Aucune note trouvée.</p>';
  return `<div class="query-block">${head} · ${results.length} résultat(s)</div>${body}</div>\n`;
}

md.use({
  renderer: {
    code(token) {
      return token.lang?.trim().toLowerCase() === 'query' ? queryHtml(token.text) : false;
    },
    link(token) {
      if (!/^file:/i.test(token.href)) return false;
      // Les navigateurs (et l'iPhone) ne peuvent pas ouvrir un dossier du Mac depuis une page web.
      let path = token.href;
      try {
        path = decodeURI(token.href.replace(/^file:\/\//i, ''));
      } catch {
        /* chemin mal encodé : affiché tel quel */
      }
      return (
        `<span class="file-link" title="${escapeHtml(path)}"><span aria-hidden="true">📁</span> ${this.parser.parseInline(token.tokens)}` +
        ` <small>(dossier du Mac, à ouvrir dans le Finder)</small></span>`
      );
    },
  },
});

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
 * @param notes  toutes les notes (pour les blocs ```query)
 */
export function toHtml(source, exists = () => true, notes = []) {
  noteExists = exists;
  allNotes = notes;
  const fm = splitFrontmatter(source);
  return propertiesHtml(fm) + md.parse(fm.body);
}

/** Markdown → HTML nettoyé par DOMPurify, prêt à afficher. */
export function renderMarkdown(source, exists = () => true, notes = []) {
  return DOMPurify.sanitize(toHtml(source, exists, notes), { ADD_ATTR: ['open'] });
}
