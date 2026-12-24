// Propriétés d'une note Obsidian : le bloc YAML tout en haut, entre deux lignes « --- ».
//
//   ---
//   type: cours
//   tags: [maths, examen]
//   aliases:
//     - Analyse
//   ---
//
// On lit seulement ce qu'Obsidian écrit lui-même dans ses propriétés :
// « clé: valeur », listes « [a, b] » ou à tirets, valeurs vides, texte entre guillemets.
// Pas de bibliothèque YAML complète : si une ligne n'est pas comprise, on le signale
// (error) et l'appli montre le bloc tel quel plutôt que d'inventer des valeurs.

const OPEN = /^---[ \t]*\r?\n/;
const CLOSE = /^(?:---|\.\.\.)[ \t]*$/m;

/**
 * Sépare les propriétés du reste de la note.
 * @returns { raw: texte YAML (ou null), body: le reste de la note, props: [{ key, value }] | null, error: bool }
 *          value = texte, ou tableau de textes pour une liste.
 */
export function splitFrontmatter(content) {
  if (!OPEN.test(content)) return { raw: null, body: content, props: null, error: false };
  const afterOpen = content.replace(OPEN, '');
  // Bloc vide « ---\n--- »
  const close = afterOpen.match(CLOSE);
  if (!close) return { raw: null, body: content, props: null, error: false };
  const raw = afterOpen.slice(0, close.index).replace(/\r?\n$/, '');
  const body = afterOpen.slice(close.index + close[0].length).replace(/^\r?\n/, '');
  const parsed = parseYaml(raw);
  return { raw, body, props: parsed.props, error: parsed.error };
}

/** Retire les guillemets autour d'un texte YAML : "a" ou 'a'. */
function unquote(s) {
  const t = s.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.at(-1) === '"') || (t[0] === "'" && t.at(-1) === "'"))) {
    return t.slice(1, -1).replace(t[0] === "'" ? /''/g : /\\"/g, t[0]);
  }
  return t;
}

/** « [a, "b, c", d] » → ['a', 'b, c', 'd'] (les virgules entre guillemets sont gardées). */
function parseFlowList(s) {
  const inner = s.trim().slice(1, -1);
  const items = [];
  let cur = '';
  let quote = null;
  for (const ch of inner) {
    if (quote) {
      if (ch === quote) quote = null;
      cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      items.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim() || items.length) items.push(cur);
  return items.map(unquote).filter((x) => x !== '');
}

/** Retire un commentaire « # … » en fin de ligne (s'il n'est pas dans des guillemets). */
function stripComment(s) {
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s;
}

/** Lit le texte YAML des propriétés → { props: [{ key, value }], error }. */
export function parseYaml(raw) {
  const props = [];
  let error = false;
  let current = null; // la dernière propriété, pour y ajouter les éléments « - x » qui suivent
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = line.match(/^\s*-\s+(.*)$|^\s*-$/);
    if (item && current) {
      if (!Array.isArray(current.value)) current.value = current.value === '' ? [] : [current.value];
      const v = unquote(stripComment(item[1] ?? ''));
      if (v !== '') current.value.push(v);
      continue;
    }
    const kv = line.match(/^([^\s:#][^:]*?)\s*:(?:\s+(.*)|\s*)$/);
    if (!kv || /^\s/.test(line)) {
      error = true;
      continue;
    }
    const valueText = stripComment(kv[2] ?? '').trim();
    let value;
    if (valueText.startsWith('[') && valueText.endsWith(']')) value = parseFlowList(valueText);
    else value = unquote(valueText);
    current = { key: unquote(kv[1]), value };
    props.push(current);
  }
  return { props, error };
}

/** Les tags d'une note (propriété « tags » ou « tag »), sans le « # » éventuel. */
export function tagsOf(props) {
  const out = [];
  for (const { key, value } of props || []) {
    if (!/^tags?$/i.test(key)) continue;
    const list = Array.isArray(value) ? value : String(value).split(/[,\s]+/);
    for (const t of list) {
      const tag = t.trim().replace(/^#/, '');
      if (tag) out.push(tag);
    }
  }
  return out;
}
