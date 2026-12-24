// Blocs de recherche intégrés d'Obsidian :
//   ```query
//   path:"00 Inbox"
//   ```
// On comprend ce qu'utilisent les coffres courants : path:, file:, tag:#, [propriété:valeur],
// "expression exacte" et mots simples (tous les critères doivent être vrais : ET).
// Le reste (OR, -exclusion, line:, section:, task:, regex…) est signalé comme non pris en charge.
import { splitFrontmatter, tagsOf } from './frontmatter.js';

const norm = (s) => String(s).normalize('NFC').toLowerCase();

/** Découpe la requête en critères, ou { unsupported } si elle utilise une syntaxe non gérée. */
export function parseQuery(text) {
  const src = text.trim();
  const terms = [];
  const re = /\s*(?:(path|file|tag|content):("([^"]*)"|\S+)|\[([^\]:]+):([^\]]*)\]|"([^"]*)"|(\S+))/gy;
  let m;
  while (re.lastIndex < src.length && (m = re.exec(src))) {
    if (m[1]) {
      const value = m[3] ?? m[2];
      terms.push({ op: m[1], value: m[1] === 'tag' ? value.replace(/^#/, '') : value });
    } else if (m[4] !== undefined) {
      terms.push({ op: 'prop', key: m[4].trim(), value: m[5].trim().replace(/^"(.*)"$/, '$1') });
    } else if (m[6] !== undefined) {
      terms.push({ op: 'text', value: m[6] });
    } else {
      const word = m[7];
      if (/^(OR|AND)$/.test(word) || /^-/.test(word) || /^\/.*\/$/.test(word) || /^[a-z-]+:/i.test(word) || /[()]/.test(word)) {
        return { unsupported: word };
      }
      terms.push({ op: 'text', value: word });
    }
  }
  return { terms };
}

/** Les tags d'une note : propriété « tags » + #tags écrits dans le texte (hors code et titres). */
export function noteTags(content) {
  const { props, body } = splitFrontmatter(content);
  const tags = tagsOf(props);
  const text = body
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/^#{1,6}\s.*$/gm, '');
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) tags.push(m[1]);
  return tags.map(norm);
}

const notePath = (n) => (n.folder ? `${n.folder}/` : '') + `${n.title}.md`;

function matches(note, term) {
  const v = norm(term.value);
  switch (term.op) {
    case 'path':
      return norm(notePath(note)).includes(v);
    case 'file':
      return norm(`${note.title}.md`).includes(v);
    case 'tag':
      // #a correspond à #a et à ses sous-tags #a/b, comme dans Obsidian
      return noteTags(note.content).some((t) => t === v || t.startsWith(`${v}/`));
    case 'prop': {
      const { props } = splitFrontmatter(note.content);
      const p = (props || []).find((x) => norm(x.key) === norm(term.key));
      if (!p) return false;
      if (!term.value) return true;
      const values = Array.isArray(p.value) ? p.value : [p.value];
      return values.some((x) => norm(x).includes(v));
    }
    case 'content':
    case 'text':
      return norm(note.title).includes(v) || norm(note.content).includes(v);
    default:
      return false;
  }
}

/** @returns { results: [notes], unsupported?: texte de la partie non comprise } */
export function runQuery(text, notes) {
  const q = parseQuery(text);
  if (q.unsupported) return { results: [], unsupported: q.unsupported };
  if (!q.terms.length) return { results: [] };
  const results = notes
    .filter((n) => q.terms.every((t) => matches(n, t)))
    .sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' }));
  return { results };
}
